# Picking a song from the iPhone's music library to learn a cover from (MusicLibraryModule.swift).
Pod::Spec.new do |s|
  s.name           = 'MusicLibrary'
  s.version        = '1.0.0'
  s.summary        = 'Pick a song from the music library'
  s.description    = 'Shows the music library picker and copies the chosen song to a temporary file'
  s.license        = 'MIT'
  s.author         = 'Tinpan'
  s.homepage       = 'https://github.com/fdsimms/songbook'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit', 'MediaPlayer', 'AVFoundation'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,c,swift}'
end
