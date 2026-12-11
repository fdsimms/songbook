const { withEntitlementsPlist } = require('@expo/config-plugins');

// The App Group the app and the share extension (targets/share) both belong to. Its `Inbox` folder
// is where the extension leaves recordings shared from Voice Memos or Files, for the app to pick up
// (src/core/inbox.ts). Must match appGroup in modules/song-files/ios/SongFilesModule.swift and in
// targets/share/ShareViewController.swift.
const APP_GROUP_ID = 'group.com.fdsimms.songbook';

const withAppGroup = (config) =>
  withEntitlementsPlist(config, (mod) => {
    const existing = mod.modResults['com.apple.security.application-groups'] ?? [];
    if (!existing.includes(APP_GROUP_ID)) {
      mod.modResults['com.apple.security.application-groups'] = [...existing, APP_GROUP_ID];
    }
    return mod;
  });

module.exports = withAppGroup;
module.exports.APP_GROUP_ID = APP_GROUP_ID;
