# The recording and playback engine (see SongAudioModule.swift).
Pod::Spec.new do |s|
  s.name           = 'SongAudio'
  s.version        = '1.0.0'
  s.summary        = 'Multitrack playback and recording with AVAudioEngine'
  s.description    = 'Plays a song timeline of clips in sync and records a new layer over it'
  s.license        = 'MIT'
  s.author         = 'Tinpan'
  s.homepage       = 'https://github.com/fdsimms/songbook'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'CoreAudioKit', 'Speech', 'MediaPlayer', 'AVKit', 'CoreMIDI'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,c,m,swift}'
end
