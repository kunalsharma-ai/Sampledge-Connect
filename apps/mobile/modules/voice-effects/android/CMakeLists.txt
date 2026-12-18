cmake_minimum_required(VERSION 3.10)
project(sampvoice C)
# One DSP for both phones: the C engine lives with the iOS sources.
add_library(sampvoice SHARED
  src/main/cpp/voice_jni.c
  ../ios/SampVoiceDsp.c
  ../ios/SampNoiseReducer.c)
target_include_directories(sampvoice PRIVATE ../ios)
target_compile_options(sampvoice PRIVATE -O2 -std=gnu11)
target_link_libraries(sampvoice m)
