// JNI glue: the Android voice changer runs the same C engine as the iPhone
// (ios/SampVoiceDsp.c), so both phones sound identical and share one tested implementation.
#include <jni.h>
#include <stdint.h>
#include <stdlib.h>
#include "SampVoiceDsp.h"

JNIEXPORT jlong JNICALL
Java_com_sampconnect_voiceeffects_VoiceNative_create(JNIEnv *env, jclass cls, jint rate) {
  (void)env; (void)cls;
  return (jlong)(intptr_t)samp_voice_create(rate);
}

JNIEXPORT void JNICALL
Java_com_sampconnect_voiceeffects_VoiceNative_destroy(JNIEnv *env, jclass cls, jlong h) {
  (void)env; (void)cls;
  samp_voice_destroy((SampVoiceEngine *)(intptr_t)h);
}

/** p: the 18 VoiceDsp numbers in the order of SampVoiceParams. */
JNIEXPORT void JNICALL
Java_com_sampconnect_voiceeffects_VoiceNative_setParams(JNIEnv *env, jclass cls, jlong h,
                                                        jfloatArray p, jboolean instant) {
  (void)cls;
  if (!h || (*env)->GetArrayLength(env, p) < 18) return;
  SampVoiceParams v;
  (*env)->GetFloatArrayRegion(env, p, 0, 18, (jfloat *)&v);
  samp_voice_set_params((SampVoiceEngine *)(intptr_t)h, v, instant);
}

/** "Strong" noise cancellation on/off (runs before the effects). */
JNIEXPORT void JNICALL
Java_com_sampconnect_voiceeffects_VoiceNative_setDenoise(JNIEnv *env, jclass cls, jlong h,
                                                         jboolean on) {
  (void)env; (void)cls;
  if (h) samp_voice_set_denoise((SampVoiceEngine *)(intptr_t)h, on ? 1 : 0);
}

JNIEXPORT jboolean JNICALL
Java_com_sampconnect_voiceeffects_VoiceNative_idle(JNIEnv *env, jclass cls, jlong h) {
  (void)env; (void)cls;
  return h ? (jboolean)samp_voice_idle((SampVoiceEngine *)(intptr_t)h) : JNI_TRUE;
}

/** Processes `buffer` (direct ByteBuffer of floats at 16-bit scale) in place. */
JNIEXPORT void JNICALL
Java_com_sampconnect_voiceeffects_VoiceNative_process(JNIEnv *env, jclass cls, jlong h,
                                                      jobject buffer, jint n) {
  (void)cls;
  float *data = (float *)(*env)->GetDirectBufferAddress(env, buffer);
  jlong cap = (*env)->GetDirectBufferCapacity(env, buffer);
  if (!h || !data || n <= 0 || cap < (jlong)n * 4) return;
  for (int i = 0; i < n; i++) data[i] /= 32768.f;
  samp_voice_process((SampVoiceEngine *)(intptr_t)h, data, n);
  for (int i = 0; i < n; i++) data[i] *= 32768.f;
}
