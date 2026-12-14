#import <AppKit/AppKit.h>
#import <MediaPlayer/MediaPlayer.h>
#import "media.h"

// AppKit and system media commands may be invoked outside a V8 scope or off the main thread.
static napi_threadsafe_function callback;
static void sendCommand(NSString *action, double value) {
  if (!callback) return;
  void *message = (__bridge_retained void *)@[action, @(value)];
  if (napi_call_threadsafe_function(callback, message, napi_tsfn_nonblocking) != napi_ok) CFRelease(message);
}

static void deliver(napi_env env, napi_value function, void *context, void *data) {
  NSArray *pair = (__bridge_transfer NSArray *)data;
  if (!env || !function) return;
  napi_value receiver, args[2];
  napi_get_undefined(env, &receiver);
  napi_create_string_utf8(env, [pair[0] UTF8String], NAPI_AUTO_LENGTH, &args[0]);
  napi_create_double(env, [pair[1] doubleValue], &args[1]);
  napi_call_function(env, receiver, function, 2, args, NULL);
}

static NSImage *symbol(NSString *name, CGFloat size) {
  NSImage *image = [NSImage imageWithSystemSymbolName:name accessibilityDescription:nil];
  return [image imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPointSize:size weight:NSFontWeightMedium]];
}

static NSString *clockLabel(double time) {
  NSInteger seconds = (NSInteger)MAX(0, time);
  return [NSString stringWithFormat:@"%ld:%02ld", (long)(seconds / 60), (long)(seconds % 60)];
}

@interface CloudPlayerPanel : NSPanel
@end
@implementation CloudPlayerPanel
- (BOOL)canBecomeKeyWindow { return YES; }
- (void)cancelOperation:(id)sender { [self orderOut:nil]; }
@end

@interface CloudMedia : NSObject <NSWindowDelegate>
@property (strong) CloudPlayerPanel *panel;
@property (strong) NSView *body;
@property (strong) NSImageView *cover;
@property (strong) NSTextField *title, *artist, *elapsed, *duration;
@property (strong) NSButton *play, *previous, *next, *mute;
@property (strong) NSSlider *progress, *volume;
@property (strong) NSDictionary *state;
@property (strong) NSMutableArray<NSArray *> *targets;
@property (strong) MPMediaItemArtwork *artwork;
@property (strong) NSTimer *ticker;
@property NSTimeInterval sampled;
@property BOOL glass, published;
- (void)update:(NSDictionary *)state image:(NSData *)data;
- (void)toggleAt:(NSPoint)point;
- (void)stop;
@end

@implementation CloudMedia

- (void)addCommand:(MPRemoteCommand *)command action:(NSString *)name {
  id token = [command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
    double value = [event isKindOfClass:MPChangePlaybackPositionCommandEvent.class]
      ? ((MPChangePlaybackPositionCommandEvent *)event).positionTime : 0;
    dispatch_async(dispatch_get_main_queue(), ^{ sendCommand(name, value); });
    return MPRemoteCommandHandlerStatusSuccess;
  }];
  if (!token) return;
  command.enabled = NO;
  [self.targets addObject:@[command, token]];
}

- (instancetype)init {
  if ((self = [super init])) {
    _targets = [NSMutableArray array];
    MPRemoteCommandCenter *commands = MPRemoteCommandCenter.sharedCommandCenter;
    [self addCommand:commands.previousTrackCommand action:@"previous"];
    [self addCommand:commands.nextTrackCommand action:@"next"];
    [self addCommand:commands.togglePlayPauseCommand action:@"toggle"];
    [self addCommand:commands.playCommand action:@"resume"];
    [self addCommand:commands.pauseCommand action:@"pause"];
    [self addCommand:commands.changePlaybackPositionCommand action:@"seek"];
    [NSWorkspace.sharedWorkspace.notificationCenter addObserver:self selector:@selector(accessibilityChanged:)
      name:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification object:nil];
  }
  return self;
}

- (NSButton *)button:(NSString *)name label:(NSString *)label action:(NSString *)action frame:(NSRect)frame size:(CGFloat)size {
  NSButton *button = [NSButton buttonWithImage:symbol(name, size) target:self action:@selector(perform:)];
  button.bordered = NO;
  button.identifier = action;
  button.toolTip = label;
  [button setAccessibilityLabel:label];
  button.frame = frame;
  [self.body addSubview:button];
  return button;
}

- (NSTextField *)text:(NSRect)frame size:(CGFloat)size primary:(BOOL)primary {
  NSTextField *label = [NSTextField labelWithString:@""];
  label.frame = frame;
  label.font = size <= 12 ? [NSFont monospacedDigitSystemFontOfSize:size weight:NSFontWeightMedium] :
    [NSFont systemFontOfSize:size weight:primary ? NSFontWeightSemibold : NSFontWeightRegular];
  label.textColor = primary ? NSColor.labelColor : NSColor.secondaryLabelColor;
  label.lineBreakMode = NSLineBreakByTruncatingTail;
  label.maximumNumberOfLines = 1;
  [self.body addSubview:label];
  return label;
}

- (NSSlider *)slider:(NSString *)key label:(NSString *)label frame:(NSRect)frame continuous:(BOOL)continuous {
  NSSlider *slider = [NSSlider sliderWithValue:0 minValue:0 maxValue:100 target:self action:@selector(perform:)];
  slider.frame = frame;
  slider.identifier = key;
  slider.continuous = continuous;
  slider.controlSize = NSControlSizeSmall;
  slider.trackFillColor = NSColor.controlAccentColor;
  [slider setAccessibilityLabel:label];
  [self.body addSubview:slider];
  return slider;
}

- (void)perform:(NSControl *)sender {
  NSString *name = sender.identifier;
  if ([name isEqual:@"show"]) [self.panel orderOut:nil];
  sendCommand(name, [sender isKindOfClass:NSSlider.class] ? sender.doubleValue : 0);
}

- (void)createPanel {
  NSRect frame = NSMakeRect(0, 0, 320, 232);
  self.panel = [[CloudPlayerPanel alloc] initWithContentRect:frame
    styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel backing:NSBackingStoreBuffered defer:NO];
  self.panel.title = @"CloudMusic 迷你播放器";
  self.panel.delegate = self;
  self.panel.releasedWhenClosed = NO;
  self.panel.hidesOnDeactivate = NO;
  self.panel.level = NSPopUpMenuWindowLevel;
  self.panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
  self.panel.opaque = NO;
  self.panel.hasShadow = YES;
  self.panel.backgroundColor = NSColor.clearColor;
  self.body = [[NSView alloc] initWithFrame:frame];
  self.body.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  self.body.wantsLayer = YES;
  self.cover = [[NSImageView alloc] initWithFrame:NSMakeRect(20, 148, 64, 64)];
  self.cover.imageScaling = NSImageScaleProportionallyUpOrDown;
  self.cover.wantsLayer = YES;
  self.cover.layer.cornerRadius = 10;
  self.cover.layer.masksToBounds = YES;
  [self.body addSubview:self.cover];
  self.title = [self text:NSMakeRect(98, 181, 168, 21) size:16 primary:YES];
  self.artist = [self text:NSMakeRect(98, 159, 194, 18) size:13 primary:NO];
  [self button:@"arrow.up.left.and.arrow.down.right" label:@"打开主窗口" action:@"show" frame:NSMakeRect(268, 182, 36, 36) size:14];
  self.progress = [self slider:@"seek" label:@"播放进度" frame:NSMakeRect(18, 118, 284, 22) continuous:NO];
  self.elapsed = [self text:NSMakeRect(20, 103, 86, 16) size:11 primary:NO];
  self.duration = [self text:NSMakeRect(214, 103, 86, 16) size:11 primary:NO];
  self.duration.alignment = NSTextAlignmentRight;
  self.previous = [self button:@"backward.fill" label:@"上一首" action:@"previous" frame:NSMakeRect(69, 55, 48, 48) size:20];
  self.play = [self button:@"play.fill" label:@"播放" action:@"toggle" frame:NSMakeRect(131, 50, 58, 58) size:30];
  self.next = [self button:@"forward.fill" label:@"下一首" action:@"next" frame:NSMakeRect(203, 55, 48, 48) size:20];
  self.mute = [self button:@"speaker.wave.2.fill" label:@"静音" action:@"mute" frame:NSMakeRect(12, 11, 36, 36) size:15];
  self.volume = [self slider:@"volume" label:@"播放器音量" frame:NSMakeRect(52, 18, 246, 22) continuous:YES];
  [self applyMaterial];
}
- (void)accessibilityChanged:(NSNotification *)note { [self applyMaterial]; }

- (void)applyMaterial {
  if (!self.panel) return;
  BOOL useGlass = NO;
#if __has_include(<AppKit/NSGlassEffectView.h>)
  if (@available(macOS 26.0, *)) {
    useGlass = !NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceTransparency && ![self.state[@"solid"] boolValue];
    if (useGlass && self.glass) return;
    if (useGlass) {
      NSGlassEffectView *glass = [[NSGlassEffectView alloc] initWithFrame:self.body.bounds];
      glass.style = NSGlassEffectViewStyleRegular;
      glass.cornerRadius = 24;
      self.body.layer.backgroundColor = nil;
      glass.contentView = self.body;
      self.panel.contentView = glass;
    }
  }
#endif
  if (!useGlass && self.panel.contentView == self.body) return;
  if (!useGlass) {
    // The accessibility and older-OS fallback is opaque. Never stack blur on a glass view.
    [self.body removeFromSuperview];
    self.panel.contentView = self.body;
    self.body.layer.cornerRadius = 24;
    self.body.layer.backgroundColor = NSColor.windowBackgroundColor.CGColor;
  }
  self.glass = useGlass;
  [self.panel invalidateShadow];
}

- (void)tick:(NSTimer *)timer {
  double duration = [self.state[@"duration"] doubleValue];
  double position = [self.state[@"position"] doubleValue];
  if ([self.state[@"advancing"] boolValue]) position += NSProcessInfo.processInfo.systemUptime - self.sampled;
  position = MIN(position, duration);
  if (!self.progress.cell.isHighlighted) self.progress.doubleValue = position;
  self.elapsed.stringValue = clockLabel(position);
  self.duration.stringValue = clockLabel(duration);
}

- (void)renderPanel {
  if (!self.panel) return;
  BOOL enabled = [self.state[@"id"] length] > 0;
  BOOL playing = [self.state[@"playing"] boolValue];
  BOOL muted = [self.state[@"muted"] boolValue] || [self.state[@"level"] doubleValue] == 0;
  self.title.stringValue = enabled ? self.state[@"title"] : @"暂无播放";
  self.artist.stringValue = enabled ? self.state[@"artist"] : @"打开主窗口选择歌曲";
  self.title.toolTip = self.title.stringValue;
  self.artist.toolTip = self.artist.stringValue;
  self.cover.image = self.artwork ? [self.artwork imageWithSize:NSMakeSize(128, 128)] : NSApp.applicationIconImage;
  self.previous.enabled = self.next.enabled = self.play.enabled = enabled;
  self.play.image = symbol(playing ? @"pause.fill" : @"play.fill", 30);
  self.play.toolTip = playing ? @"暂停" : @"播放";
  [self.play setAccessibilityLabel:self.play.toolTip];
  self.progress.enabled = enabled && [self.state[@"duration"] doubleValue] > 0;
  self.progress.maxValue = MAX(1, [self.state[@"duration"] doubleValue]);
  self.mute.image = symbol(muted ? @"speaker.slash.fill" : @"speaker.wave.2.fill", 15);
  self.mute.toolTip = muted ? @"取消静音" : @"静音";
  [self.mute setAccessibilityLabel:self.mute.toolTip];
  if (!self.volume.cell.isHighlighted) self.volume.doubleValue = muted ? 0 : [self.state[@"level"] doubleValue];
  [self tick:nil];
  [self.ticker invalidate];
  self.ticker = nil;
  // The compact player owns no background clock. Extrapolate only while visible and advancing.
  if (self.panel.visible && [self.state[@"advancing"] boolValue]) {
    self.ticker = [NSTimer scheduledTimerWithTimeInterval:0.5 target:self selector:@selector(tick:) userInfo:nil repeats:YES];
    self.ticker.tolerance = 0.08;
  }
}

- (void)toggleAt:(NSPoint)point {
  if (self.panel.visible) { [self.panel orderOut:nil]; return; }
  if (!self.panel) [self createPanel];
  // Electron reports global points from the primary screen's top left, AppKit uses bottom left.
  point.y = NSMaxY(NSScreen.screens.firstObject.frame) - point.y;
  NSScreen *screen = NSScreen.mainScreen;
  for (NSScreen *candidate in NSScreen.screens) {
    if (NSPointInRect(point, candidate.frame)) { screen = candidate; break; }
  }
  NSRect visible = screen.visibleFrame;
  CGFloat x = MAX(NSMinX(visible) + 8, MIN(point.x - 160, NSMaxX(visible) - 328));
  CGFloat y = MIN(point.y, NSMaxY(visible)) - 6;
  [self.panel setFrameTopLeftPoint:NSMakePoint(round(x), round(y))];
  [self.panel makeKeyAndOrderFront:nil];
  [self renderPanel];
}

- (void)windowDidResignKey:(NSNotification *)note {
  [self.ticker invalidate];
  self.ticker = nil;
  [self.panel orderOut:nil];
  sendCommand(@"hidden", 0);
}

- (void)update:(NSDictionary *)state image:(NSData *)data {
  BOOL changed = ![state[@"id"] isEqual:self.state[@"id"]] ||
    ![state[@"artworkRevision"] isEqual:self.state[@"artworkRevision"]];
  BOOL materialChanged = ![state[@"solid"] isEqual:self.state[@"solid"]];
  self.state = state;
  self.sampled = NSProcessInfo.processInfo.systemUptime;
  if (changed) self.artwork = nil;
  if (data.length) {
    NSImage *cover = [[NSImage alloc] initWithData:data];
    if (cover.isValid) {
      // The system may ask for artwork off the main thread. Reuse one decoded image per song.
      self.artwork = [[MPMediaItemArtwork alloc] initWithBoundsSize:cover.size requestHandler:^NSImage *(CGSize size) {
        return cover;
      }];
    }
  }
  if (materialChanged) [self applyMaterial];
  if (self.panel.visible) [self renderPanel];
  if (![state[@"publish"] boolValue]) return;
  MPNowPlayingInfoCenter *center = MPNowPlayingInfoCenter.defaultCenter;
  BOOL enabled = [state[@"id"] length] > 0;
  for (NSArray *pair in self.targets) ((MPRemoteCommand *)pair.firstObject).enabled = enabled;
  if (!enabled) {
    if (self.published) {
      center.playbackState = MPNowPlayingPlaybackStateStopped;
      center.nowPlayingInfo = nil;
    }
    self.published = NO;
    return;
  }
  BOOL advancing = [state[@"advancing"] boolValue];
  NSMutableDictionary *info = [@{
    MPMediaItemPropertyTitle:state[@"title"], MPMediaItemPropertyArtist:state[@"artist"],
    MPMediaItemPropertyAlbumTitle:state[@"album"], MPMediaItemPropertyPlaybackDuration:state[@"duration"],
    MPNowPlayingInfoPropertyElapsedPlaybackTime:state[@"position"],
    MPNowPlayingInfoPropertyPlaybackRate:advancing ? @1.0 : @0.0,
    MPNowPlayingInfoPropertyDefaultPlaybackRate:@1.0
  } mutableCopy];
  if (self.artwork) info[MPMediaItemPropertyArtwork] = self.artwork;
  center.nowPlayingInfo = info;
  center.playbackState = advancing ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
  self.published = YES;
}

- (void)stop {
  [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:self];
  [self.ticker invalidate];
  self.panel.delegate = nil;
  [self.panel close];
  for (NSArray *pair in self.targets) [pair[0] removeTarget:pair[1]];
  if (self.published) {
    MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo = nil;
    MPNowPlayingInfoCenter.defaultCenter.playbackState = MPNowPlayingPlaybackStateStopped;
  }
}
@end
static CloudMedia *media;

static void dispose(void *data) {
  [media stop];
  media = nil;
  if (callback) napi_release_threadsafe_function(callback, napi_tsfn_abort);
  callback = NULL;
}

static napi_value configure(napi_env env, napi_callback_info info) {
  size_t count = 1;
  napi_value function, name, result;
  napi_get_cb_info(env, info, &count, &function, NULL, NULL);
  napi_create_string_utf8(env, "CloudMusicMedia", NAPI_AUTO_LENGTH, &name);
  if (count == 1 && !callback &&
      napi_create_threadsafe_function(env, function, NULL, name, 0, 1, NULL, NULL, NULL, deliver, &callback) == napi_ok) {
    napi_unref_threadsafe_function(env, callback);
    media = [CloudMedia new];
    // Keep mpv in control if MediaPlayer couldn't register the full remote command set.
    if (media.targets.count != 6) dispose(NULL);
  }
  napi_get_boolean(env, media != nil, &result);
  return result;
}

static napi_value update(napi_env env, napi_callback_info info) {
  size_t count = 2, length = 0;
  napi_value args[2];
  void *bytes = NULL;
  if (!media || napi_get_cb_info(env, info, &count, args, NULL, NULL) != napi_ok || count < 1 ||
      napi_get_buffer_info(env, args[0], &bytes, &length) != napi_ok || length > 65536) return NULL;
  NSDictionary *state = [NSJSONSerialization JSONObjectWithData:[NSData dataWithBytes:bytes length:length] options:0 error:NULL];
  if (![state isKindOfClass:NSDictionary.class]) return NULL;
  NSData *image = nil;
  if (count > 1 && napi_get_buffer_info(env, args[1], &bytes, &length) == napi_ok && length <= 2097152)
    image = [NSData dataWithBytes:bytes length:length];
  [media update:state image:image];
  return NULL;
}

static napi_value toggle(napi_env env, napi_callback_info info) {
  size_t count = 2;
  napi_value args[2], result;
  double x, y;
  if (napi_get_cb_info(env, info, &count, args, NULL, NULL) == napi_ok && count == 2 &&
      napi_get_value_double(env, args[0], &x) == napi_ok && napi_get_value_double(env, args[1], &y) == napi_ok)
    [media toggleAt:NSMakePoint(x, y)];
  napi_get_boolean(env, media.panel.visible, &result);
  return result;
}

// Keep the diagnostic surface read-only, like inspectGlass. No track metadata crosses this boundary.
static napi_value inspect(napi_env env, napi_callback_info info) {
  NSDictionary *status = @{
    @"visible":@(media.panel.visible), @"panel":@(media.panel.windowNumber),
    @"material":NSStringFromClass(media.panel.contentView.class) ?: @"",
    @"published":@(media.published), @"artwork":@(media.artwork != nil),
    @"timer":@(media.ticker.valid), @"volume":@(media.volume.doubleValue),
    @"elapsed":@(media.progress.doubleValue), @"targets":@(media.targets.count),
  };
  NSData *json = [NSJSONSerialization dataWithJSONObject:status options:0 error:NULL];
  napi_value result;
  napi_create_string_utf8(env, json.bytes, json.length, &result);
  return result;
}

static napi_value shutdownMedia(napi_env env, napi_callback_info info) {
  dispose(NULL);
  return NULL;
}

void registerMedia(napi_env env, napi_value module) {
  napi_property_descriptor properties[] = {
    {"configureMedia", NULL, configure, NULL, NULL, NULL, napi_default, NULL},
    {"updateMedia", NULL, update, NULL, NULL, NULL, napi_default, NULL},
    {"toggleMiniPlayer", NULL, toggle, NULL, NULL, NULL, napi_default, NULL},
    {"inspectMedia", NULL, inspect, NULL, NULL, NULL, napi_default, NULL},
    {"stopMedia", NULL, shutdownMedia, NULL, NULL, NULL, napi_default, NULL},
  };
  napi_define_properties(env, module, sizeof(properties) / sizeof(properties[0]), properties);
  napi_add_env_cleanup_hook(env, dispose, NULL);
}
