#import "Raised.h"

NSString *_Nullable TinpanRaised(void (NS_NOESCAPE ^block)(void)) {
  @try {
    block();
  } @catch (NSException *exception) {
    return exception.reason ?: exception.name;
  }
  return nil;
}
