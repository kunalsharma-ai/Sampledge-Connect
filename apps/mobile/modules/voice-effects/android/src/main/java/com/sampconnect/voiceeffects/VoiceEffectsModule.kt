package com.sampconnect.voiceeffects

import com.livekit.reactnative.LiveKitReactNative
import com.livekit.reactnative.audio.processing.AudioProcessorInterface
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.nio.ByteBuffer

/** The C engine (shared with the iPhone build), via JNI. */
object VoiceNative {
  init {
    System.loadLibrary("sampvoice")
  }

  @JvmStatic external fun create(rate: Int): Long
  @JvmStatic external fun destroy(handle: Long)
  @JvmStatic external fun setParams(handle: Long, params: FloatArray, instant: Boolean)
  @JvmStatic external fun setDenoise(handle: Long, on: Boolean)
  @JvmStatic external fun idle(handle: Long): Boolean
  @JvmStatic external fun process(handle: Long, buffer: ByteBuffer, frames: Int)
}

/**
 * Plugs the voice changer into the call's microphone path: WebRTC hands every 10 ms of the
 * (already echo-cancelled) microphone to `processAudio` after its own processing and before
 * encoding, so the others hear the changed voice. Runs entirely on the phone.
 */
class VoiceEffectsProcessor : AudioProcessorInterface {
  private val lock = Any()
  private var handle = 0L
  /** The 18 VoiceDsp numbers (see SampVoiceParams in ios/SampVoiceDsp.h). */
  private var params = FloatArray(18)
  /** "Strong" noise cancellation (C noise reducer before the effects). */
  private var denoise = false

  fun setParams(p: FloatArray, strong: Boolean) {
    synchronized(lock) {
      params = p
      denoise = strong
      if (handle != 0L) {
        VoiceNative.setParams(handle, p, p[0] == 0f)
        VoiceNative.setDenoise(handle, strong)
      }
    }
  }

  override fun isEnabled(): Boolean = true
  override fun getName(): String = "sampconnect-voice-effects"

  private fun recreate(rate: Int) {
    synchronized(lock) {
      if (handle != 0L) VoiceNative.destroy(handle)
      handle = VoiceNative.create(rate)
      VoiceNative.setParams(handle, params, true)
      VoiceNative.setDenoise(handle, denoise)
    }
  }

  override fun initializeAudioProcessing(sampleRateHz: Int, numChannels: Int) = recreate(sampleRateHz)

  override fun resetAudioProcessing(newRate: Int) = recreate(newRate)

  override fun processAudio(numBands: Int, numFrames: Int, buffer: ByteBuffer) {
    synchronized(lock) {
      val h = handle
      if (h == 0L || VoiceNative.idle(h) || !buffer.isDirect) return
      // The frame is the full-band channel: floats at 16-bit scale (±32768).
      VoiceNative.process(h, buffer, numFrames)
    }
  }
}

class VoiceEffectsModule : Module() {
  private val processor = VoiceEffectsProcessor()
  private var attached = false

  /** Attaches to the microphone path. False until WebRTC has started (no call yet). */
  private fun attach(): Boolean {
    if (attached) return true
    return try {
      LiveKitReactNative.audioProcessingController.capturePostProcessor = processor
      attached = true
      true
    } catch (_: Throwable) {
      false
    }
  }

  override fun definition() = ModuleDefinition {
    Name("SampVoiceEffects")

    /**
     * Sets the effect (VoiceDsp JSON from @sampledge/contracts; wet 0 = normal voice) and
     * `denoise` 1 for "Strong" noise cancellation.
     */
    Function("setParams") { json: String ->
      val o = JSONObject(json)
      // Order of SampVoiceParams; defaults are the normal voice.
      val keys = listOf(
        "wet" to 0f, "pitchRatio" to 1f, "lowShelfDb" to 0f, "lowpassHz" to 16000f,
        "highpassHz" to 60f, "peakHz" to 0f, "peakDb" to 0f, "ringHz" to 30f, "ringMix" to 0f,
        "ringSweepHz" to 0f, "combDelay" to 0f, "combFeedback" to 0f, "drive" to 0f,
        "echoDelay" to 0.28f, "echoFeedback" to 0f, "echoMix" to 0f, "reverbSeconds" to 1.6f,
        "reverbMix" to 0f,
      )
      processor.setParams(
        FloatArray(keys.size) { i -> o.optDouble(keys[i].first, keys[i].second.toDouble()).toFloat() },
        o.optDouble("denoise", 0.0) > 0.5,
      )
      attach()
    }
  }
}
