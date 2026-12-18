#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * The voice changer in the call's microphone path on iPhone. Registered with LiveKit's
 * LKAudioProcessingManager as a capture post-processor (looked up at runtime, so this module
 * builds with or without @livekit/react-native's headers). WebRTC hands it every 10 ms of the
 * echo-cancelled microphone before encoding; it changes the samples in place.
 */
@interface SampVoiceProcessor : NSObject

+ (instancetype)shared;
/** Sets the effect from VoiceDsp JSON (@sampledge/contracts). wet 0 = normal voice. */
- (void)setParamsJSON:(NSString *)json;
/** Registers with the call audio. NO when LiveKit's audio processing isn't in this build. */
- (BOOL)attach;

// LKExternalAudioProcessingDelegate (called by LiveKit on the audio thread).
- (void)audioProcessingInitializeWithSampleRate:(size_t)sampleRateHz channels:(size_t)channels;
- (void)audioProcessingProcess:(id)audioBuffer;
- (void)audioProcessingRelease;

@end

NS_ASSUME_NONNULL_END
