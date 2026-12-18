#import "SampVoiceProcessor.h"
#import "SampVoiceDsp.h"
#import <os/lock.h>

/** What we use of LKRTCAudioBuffer (WebRTC's float buffer at 16-bit scale). */
@protocol SampAudioBuffer <NSObject>
@property(nonatomic, readonly) size_t channels;
@property(nonatomic, readonly) size_t frames;
- (float *)rawBufferForChannel:(size_t)channel;
@end

@implementation SampVoiceProcessor {
  SampVoiceEngine *_engine;
  SampVoiceParams _params;
  int _denoise; // "Strong" noise cancellation
  os_unfair_lock _lock;
  BOOL _attached;
  float *_scratch;
  size_t _scratchSize;
}

+ (instancetype)shared {
  static SampVoiceProcessor *s;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ s = [SampVoiceProcessor new]; });
  return s;
}

- (instancetype)init {
  if ((self = [super init])) {
    _params = samp_voice_default_params();
    _lock = OS_UNFAIR_LOCK_INIT;
  }
  return self;
}

- (void)dealloc {
  samp_voice_destroy(_engine);
  free(_scratch);
}

static float num(NSDictionary *d, NSString *k, float fallback) {
  id v = d[k];
  return [v isKindOfClass:[NSNumber class]] ? [v floatValue] : fallback;
}

- (void)setParamsJSON:(NSString *)json {
  NSData *data = [json dataUsingEncoding:NSUTF8StringEncoding];
  NSDictionary *o = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
  if (![o isKindOfClass:[NSDictionary class]]) return;
  SampVoiceParams d = samp_voice_default_params(), p;
  p.wet = num(o, @"wet", 0);
  p.pitchRatio = num(o, @"pitchRatio", d.pitchRatio);
  p.lowShelfDb = num(o, @"lowShelfDb", d.lowShelfDb);
  p.lowpassHz = num(o, @"lowpassHz", d.lowpassHz);
  p.highpassHz = num(o, @"highpassHz", d.highpassHz);
  p.peakHz = num(o, @"peakHz", d.peakHz);
  p.peakDb = num(o, @"peakDb", d.peakDb);
  p.ringHz = num(o, @"ringHz", d.ringHz);
  p.ringMix = num(o, @"ringMix", d.ringMix);
  p.ringSweepHz = num(o, @"ringSweepHz", d.ringSweepHz);
  p.combDelay = num(o, @"combDelay", d.combDelay);
  p.combFeedback = num(o, @"combFeedback", d.combFeedback);
  p.drive = num(o, @"drive", d.drive);
  p.echoDelay = num(o, @"echoDelay", d.echoDelay);
  p.echoFeedback = num(o, @"echoFeedback", d.echoFeedback);
  p.echoMix = num(o, @"echoMix", d.echoMix);
  p.reverbSeconds = num(o, @"reverbSeconds", d.reverbSeconds);
  p.reverbMix = num(o, @"reverbMix", d.reverbMix);
  p = samp_voice_safe(p);
  int denoise = num(o, @"denoise", 0) > 0.5f;
  os_unfair_lock_lock(&_lock);
  _params = p;
  _denoise = denoise;
  if (_engine) {
    samp_voice_set_params(_engine, p, p.wet == 0);
    samp_voice_set_denoise(_engine, denoise);
  }
  os_unfair_lock_unlock(&_lock);
}

- (BOOL)attach {
  if (_attached) return YES;
  Class manager = NSClassFromString(@"LKAudioProcessingManager");
  SEL shared = NSSelectorFromString(@"sharedInstance");
  SEL add = NSSelectorFromString(@"addCapturePostProcessor:");
  if (!manager || ![manager respondsToSelector:shared]) return NO;
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Warc-performSelector-leaks"
  id m = [manager performSelector:shared];
  if (![m respondsToSelector:add]) return NO;
  [m performSelector:add withObject:self];
#pragma clang diagnostic pop
  _attached = YES;
  return YES;
}

- (void)audioProcessingInitializeWithSampleRate:(size_t)sampleRateHz channels:(size_t)channels {
  os_unfair_lock_lock(&_lock);
  samp_voice_destroy(_engine);
  _engine = samp_voice_create((int)sampleRateHz);
  samp_voice_set_params(_engine, _params, 1);
  samp_voice_set_denoise(_engine, _denoise);
  os_unfair_lock_unlock(&_lock);
}

- (void)audioProcessingProcess:(id)audioBuffer {
  if (!os_unfair_lock_trylock(&_lock)) return; // never block the audio thread
  SampVoiceEngine *e = _engine;
  if (e && !samp_voice_idle(e) && [audioBuffer respondsToSelector:@selector(rawBufferForChannel:)]) {
    id<SampAudioBuffer> b = audioBuffer;
    size_t n = b.frames;
    if (_scratchSize < n) {
      free(_scratch);
      _scratch = malloc(n * sizeof(float));
      _scratchSize = _scratch ? n : 0;
    }
    if (_scratch) {
      // Process channel 0 and copy it to any others (the microphone is mono).
      float *ch0 = [b rawBufferForChannel:0];
      for (size_t i = 0; i < n; i++) _scratch[i] = ch0[i] / 32768.f;
      samp_voice_process(e, _scratch, (int)n);
      for (size_t c = 0; c < b.channels; c++) {
        float *ch = [b rawBufferForChannel:c];
        for (size_t i = 0; i < n; i++) ch[i] = _scratch[i] * 32768.f;
      }
    }
  }
  os_unfair_lock_unlock(&_lock);
}

- (void)audioProcessingRelease {
  os_unfair_lock_lock(&_lock);
  samp_voice_destroy(_engine);
  _engine = NULL;
  os_unfair_lock_unlock(&_lock);
}

@end
