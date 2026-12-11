# Reads and writes the songs folder, which can be in iCloud Drive (see SongFilesModule.swift).
Pod::Spec.new do |s|
  s.name           = 'SongFiles'
  s.version        = '1.0.0'
  s.summary        = 'Coordinated file access to the songs folder'
  s.description    = 'Coordinated file access to the songs folder, in iCloud Drive or on the device'
  s.license        = 'MIT'
  s.author         = 'Songbook'
  s.homepage       = 'https://github.com/fdsimms/songbook'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,c,swift}'
end
