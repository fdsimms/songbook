# Pointer hover for a trackpad or mouse on iPad and the Mac (HoverModule.swift).
Pod::Spec.new do |s|
  s.name           = 'Hover'
  s.version        = '1.0.0'
  s.summary        = 'Pointer hover'
  s.description    = 'Tells JavaScript when a trackpad or mouse pointer enters or leaves a view'
  s.license        = 'MIT'
  s.author         = 'Tinpan'
  s.homepage       = 'https://github.com/fdsimms/songbook'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,c,swift}'
end
