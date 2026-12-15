# Keyboard shortcuts for a hardware keyboard: the Mac, or an iPad or iPhone with one (KeyCommandsModule.swift).
Pod::Spec.new do |s|
  s.name           = 'KeyCommands'
  s.version        = '1.0.0'
  s.summary        = 'Keyboard shortcuts'
  s.description    = 'Keyboard shortcuts for a hardware keyboard, reported to JavaScript'
  s.license        = 'MIT'
  s.author         = 'Tinpan'
  s.homepage       = 'https://github.com/fdsimms/songbook'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit', 'GameController'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,c,swift}'
end
