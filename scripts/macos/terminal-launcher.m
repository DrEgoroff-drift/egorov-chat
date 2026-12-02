#import <Foundation/Foundation.h>

int main(void) {
  @autoreleasepool {
    NSURL *script = [NSBundle.mainBundle URLForResource:@"Pi Terminal" withExtension:@"command"];
    if (!script) return 1;
    NSTask *open = [[NSTask alloc] init];
    open.executableURL = [NSURL fileURLWithPath:@"/usr/bin/open"];
    open.arguments = @[@"-a", @"/System/Applications/Utilities/Terminal.app", script.path];
    if (![open launchAndReturnError:nil]) return 1;
    [open waitUntilExit];
    return open.terminationStatus;
  }
}
