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

  @JvmStatic external fun keys(): Array<String>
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
  /** The VoiceDsp numbers in the order of VoiceNative.keys(); null = normal voice. */
  private var params: FloatArray? = null
  /** "High" noise cancellation (C noise reducer before the effects). */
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
      params?.let { VoiceNative.setParams(handle, it, true) }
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
     * `denoise` 1 for "High" noise cancellation.
     */
    Function("setParams") { json: String ->
      val o = JSONObject(json)
      processor.setParams(
        // A number that is missing goes in as NaN: the engine replaces it with "neutral".
        VoiceNative.keys().map { o.optDouble(it, Double.NaN).toFloat() }.toFloatArray(),
        o.optDouble("denoise", 0.0) > 0.5,
      )
      attach()
    }
  }
}
