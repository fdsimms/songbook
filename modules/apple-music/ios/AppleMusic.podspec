# Playing a cover's original recording from Apple Music with MusicKit (AppleMusicModule.swift).
Pod::Spec.new do |s|
  s.name           = 'AppleMusic'
  s.version        = '1.0.0'
  s.summary        = 'Play a song from Apple Music'
  s.description    = 'Asks for permission to use Apple Music and plays one song from its catalog with the app-scoped player'
  s.license        = 'MIT'
  s.author         = 'Tinpan'
  s.homepage       = 'https://github.com/fdsimms/songbook'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,c,swift}'
end
