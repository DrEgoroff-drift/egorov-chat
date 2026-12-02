// One user-initiated shot. No stream, desktop fallback, temp file, clipboard or audio.
#import <Cocoa/Cocoa.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <CoreGraphics/CoreGraphics.h>
#include <unistd.h>
static void fail(NSString *why){fprintf(stderr,"%s\n",why.UTF8String);exit(1);}
static NSDictionary *target(CGPoint p,NSSet *skip){
 NSArray *rows=CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly|kCGWindowListExcludeDesktopElements,kCGNullWindowID));
 for(NSDictionary *r in rows){CGRect b;NSNumber *wid=r[(id)kCGWindowNumber];if([skip containsObject:wid]||[r[(id)kCGWindowAlpha] doubleValue]<=0||!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)r[(id)kCGWindowBounds],&b)||!CGRectContainsPoint(b,p))continue;
  // Do not look through an overlay to a different, potentially private, window.
  if([r[(id)kCGWindowLayer] intValue]!=0||b.size.width<20||b.size.height<20||[r[(id)kCGWindowSharingState] intValue]==kCGWindowSharingNone)return nil;
  return r;
 }return nil;
}
int main(int argc,const char **argv){@autoreleasepool{
 if(argc==2&&!strcmp(argv[1],"--check"))return CGPreflightScreenCaptureAccess()?0:2;
 alarm(18);
 if(argc<3)fail(@"Не указана точка броска");CGPoint p=CGPointMake(atof(argv[1]),atof(argv[2]));NSMutableSet *skip=[NSMutableSet new];for(int i=3;i<argc;i++)[skip addObject:@(atoi(argv[i]))];
 if(@available(macOS 14.0,*)){
  if(!CGPreflightScreenCaptureAccess()){CGRequestScreenCaptureAccess();fail(@"Разрешите запись экрана в настройках конфиденциальности macOS и повторите бросок.");}
  NSDictionary *r=target(p,skip);if(!r)fail(@"Под хвостом нет доступного окна. Бросьте Пинга внутрь окна приложения.");NSNumber *wid=r[(id)kCGWindowNumber],*pid=r[(id)kCGWindowOwnerPID];
  // Optional extra restriction for the disposable native smoke test.
  const char *expected=getenv("PI_SHOT_EXPECT_WINDOW");if(expected&&wid.unsignedIntValue!=(unsigned int)strtoul(expected,NULL,10))fail(@"Тестовое окно больше не находится в точке броска.");
  [SCShareableContent getShareableContentExcludingDesktopWindows:YES onScreenWindowsOnly:YES completionHandler:^(SCShareableContent *content,NSError *error){@autoreleasepool{
   if(error)fail(@"macOS не разрешила получить окно. Проверьте доступ к записи экрана.");SCWindow *window=nil;for(SCWindow *w in content.windows)if(w.windowID==wid.unsignedIntValue&&w.owningApplication.processID==pid.intValue){window=w;break;}
   if(!window)fail(@"Окно закрыто или недоступно.");NSDictionary *now=target(p,skip);if(![now[(id)kCGWindowNumber] isEqual:wid]||![now[(id)kCGWindowOwnerPID] isEqual:pid])fail(@"Под Пингом сменилось окно — бросьте его ещё раз.");
   SCContentFilter *filter=[[SCContentFilter alloc] initWithDesktopIndependentWindow:window];SCStreamConfiguration *cfg=[SCStreamConfiguration new];CGFloat scale=MIN(2,1800.0/MAX(1,MAX(window.frame.size.width,window.frame.size.height)));cfg.width=MAX(1,round(window.frame.size.width*scale));cfg.height=MAX(1,round(window.frame.size.height*scale));cfg.showsCursor=NO;cfg.capturesAudio=NO;
   [SCScreenshotManager captureImageWithFilter:filter configuration:cfg completionHandler:^(CGImageRef img,NSError *err){@autoreleasepool{
    if(err||!img)fail(@"Не удалось снять выбранное окно.");NSBitmapImageRep *rep=[[NSBitmapImageRep alloc] initWithCGImage:img];NSData *jpeg=[rep representationUsingType:NSBitmapImageFileTypeJPEG properties:@{NSImageCompressionFactor:@0.86}];if(!jpeg||jpeg.length>3500000)fail(@"Не удалось подготовить кадр окна.");
    NSData *json=[NSJSONSerialization dataWithJSONObject:@{@"app":window.owningApplication.applicationName?:@"Приложение",@"title":window.title?:@"",@"mimeType":@"image/jpeg",@"data":[jpeg base64EncodedStringWithOptions:0]} options:0 error:nil];fwrite(json.bytes,1,json.length,stdout);fflush(stdout);exit(0);
   }}];
  }}];dispatch_main();
 }else fail(@"Захват отдельного окна требует macOS 14 или новее.");
}return 1;}
