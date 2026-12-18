Pod::Spec.new do |s|
  s.name           = 'VoiceEffects'
  s.version        = '0.1.0'
  s.summary        = 'Real-time voice changer for calls, on the device'
  s.description    = 'SampConnect: changes the microphone sound in calls with plain DSP (no AI, no third-party code) inside the WebRTC capture path.'
  s.author         = 'SampConnect'
  s.homepage       = 'https://github.com/kunalsharma-ai/sampledge-connect'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # LiveKit's audio processing manager is looked up at runtime (livekit-react-native).
  s.dependency 'livekit-react-native'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = '**/*.{h,m,c,swift}'
  s.public_header_files = 'SampVoiceProcessor.h'
end
