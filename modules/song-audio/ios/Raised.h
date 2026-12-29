#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Runs `block`, and returns why when it raised an Objective-C exception, or nil when it didn't. AVAudioEngine
/// refuses some calls that way (a tap or a connection in a format the hardware isn't running), and Swift can't
/// catch it: without this the app closes.
FOUNDATION_EXPORT NSString *_Nullable TinpanRaised(void (NS_NOESCAPE ^block)(void));

NS_ASSUME_NONNULL_END
