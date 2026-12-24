# Audio files dragged onto a view, from Finder on the Mac or Files on iPad (FileDropModule.swift).
Pod::Spec.new do |s|
  s.name           = 'FileDrop'
  s.version        = '1.0.0'
  s.summary        = 'Dropped audio files'
  s.description    = 'Hands JavaScript the audio files dragged onto a view'
  s.license        = 'MIT'
  s.author         = 'Tinpan'
  s.homepage       = 'https://github.com/fdsimms/songbook'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit', 'UniformTypeIdentifiers'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,c,swift}'
end
