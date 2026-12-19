type Step = {
  tab?: 'styles' | 'animator' | 'saved';
  section?: 'palette' | 'controls' | 'device';
  target: string;
  placement: 'bottom' | 'top' | 'left' | 'right';
  title: string;
  body: string;
};

const shared: Step[] = [
  { target: '.stage-head', placement: 'bottom', title: 'Read the signal',
    body: 'A moving wave means playback is running. Pause it to hold a frame. A flat line marks a paused or idle preview.' },
  { target: '[data-tour="modes"]', placement: 'right', title: 'Choose a workspace',
    body: 'Browse styles, create an animation in Animator or open a saved look. Bookmark any mode to return directly.' },
  { target: '#btnConnect', placement: 'bottom', title: 'Connect when ready',
    body: 'You can design and save before connecting. Use Chrome or Edge on desktop and connect over USB to light a supported keyboard.' },
];

const steps: Step[] = [
  { tab: 'styles', target: '.style-filters', placement: 'left', title: 'Find a style',
    body: 'Search by name or collection. Try Vortex for motion or select a reactive effect and type to light the keys.' },
  { tab: 'styles', section: 'palette', target: '.adjustment-nav', placement: 'top', title: 'Tune the lighting',
    body: 'Adjust brightness and speed in Controls. Open Palette to sample an image or paste up to six hex colours. Click a swatch for the screen eyedropper in supported browsers.' },
  { tab: 'styles', target: '#daemonDock', placement: 'left', title: 'Keep playing after closing the tab',
    body: 'Install the Windows daemon, connect your board and select Run in background below the style list. Stop ends desktop playback.' },
  { tab: 'styles', section: 'device', target: '#settings-device', placement: 'top', title: 'Store lighting on the board',
    body: 'The Keyboard panel saves one still frame. Reset lighting replaces it with static white.' },
  { tab: 'animator', target: '.template-actions', placement: 'left', title: 'Start a loop',
    body: 'Try I love you or open Scrolling text to make your own message. New loop starts blank. Undo brings back the previous draft.' },
  { tab: 'animator', target: '.keyboard-surface', placement: 'bottom', title: 'Paint the keys',
    body: 'Select marks keys without painting. Use Brush to paint, or choose Gradient and click a start and end key. Esc clears the selection.' },
  { tab: 'animator', target: '#addKeyTrack', placement: 'left', title: 'Give a key its own timeline',
    body: 'Choose + Key track and press a key. Paint the keys you want to light up when you press it. Each track plays once over Main loop.' },
  { tab: 'animator', target: '.reaction-tools', placement: 'left', title: 'React to typing',
    body: 'An optional typing preset covers keys without a track. Test keys lets you try combinations without editing the project. Esc returns to editing.' },
  { tab: 'animator', target: '.layer-tools', placement: 'left', title: 'Build up to four layers',
    body: 'On Main loop, Ctrl or Cmd + click selects multiple layers. With the layer buttons focused, Delete or Backspace removes the selection. Undo restores it.' },
  { tab: 'animator', target: '#timeline', placement: 'top', title: 'Edit up to 96 frames',
    body: 'Drag the ruler to preview or drag frames to reorder. Pan scrolls when frames extend off screen. Shift + click selects a range. Duration edits the selection. Ctrl or Cmd + D duplicates it.' },
  { tab: 'animator', target: '.animation-files', placement: 'left', title: 'Play or export',
    body: 'Import a GIF up to 32 MB. Remove GIF restores your draft. Export JSON keeps all layers and timings. Run in background sends a copy to the Windows daemon.' },
  { tab: 'saved', target: '#tab-saved .panel-head', placement: 'left', title: 'Keep your favourites',
    body: 'Save preset keeps a local copy of a style or animation. Search your collection, rename entries and reopen animations for editing.' },
];

export function tourSteps(live: boolean, active: string) {
  // A walkthrough must never interrupt a running device or daemon preview.
  return [...shared, ...steps.filter(step => !live || step.tab === active)];
}
