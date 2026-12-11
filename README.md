# YouTube Video Dark Mode

Dark mode for the **video itself**, not just the YouTube page.

YouTube's dark theme turns the page dark, but the moment a lecture puts up a white slide or a whiteboard, you're staring at a flashlight at 2am. This extension darkens the white parts *inside* the video in real time, while leaving the teacher, skin tones and coloured markers alone.



<img width="1912" height="977" alt="image" src="https://github.com/user-attachments/assets/19778389-869f-428d-a7ee-c75826b432fd" />

<img width="1917" height="972" alt="image" src="https://github.com/user-attachments/assets/7c13eda2-e34e-41f1-a754-62d812fbaa55" />



## What it does

- Turns white slides, whiteboards, cards and captions dark
- Flips dark text on white to light text, so it stays readable
- Keeps people, faces and colours normal (red marker stays red)
- Leaves white text on coloured banners alone
- Runs on the GPU with a WebGL shader, so it's smooth even at 1080p

## Install

It's not on the Chrome Web Store yet, so you load it manually. Takes about 30 seconds.

1. Download this repo (green **Code** button → **Download ZIP**) and unzip it
2. Open `chrome://extensions`
3. Turn on **Developer mode** (top right)
4. Click **Load unpacked** and pick the unzipped folder
5. Open any YouTube video (refresh the tab if it was already open)

Works on Chrome, Edge, Brave, Arc and other Chromium browsers. Needs hardware acceleration turned on.

## Usage

- **Alt + I** toggles it on and off
- Click the extension icon for settings:
  - **Darkness**: how dark the whites go
  - **What counts as white**: slide it up if light grey or shadowy parts of a board aren't getting darkened

## How it works

A canvas sits exactly on top of the YouTube video and redraws every frame through a fragment shader. For each pixel the shader looks at the surrounding area:

- **White pixel, with a solidly white side** → part of a slide or board → darken it
- **Dark, neutral pixel with white in every direction** → text on a slide → lighten it
- **Anything coloured, or enclosed by colour** → leave it alone

Only brightness is flipped, so hues survive. Checking each side separately (instead of just averaging the neighbourhood) is what stops a white halo forming around people standing in front of a board.

## Known limits

- Videos with very uneven lighting can leave a few light grey patches. Bump the sensitivity slider
- A person wearing a plain white shirt in front of a white slide will get darkened too
- Doesn't touch thumbnails or previews, only the main player

## Privacy

No tracking, no network requests, no data leaves your browser. The only permission is `storage`, used to remember your settings.

## Contributing

Issues and PRs welcome. If you find a video where it looks wrong, open an issue with the link and a timestamp.

## License

MIT © Kedar Sarnobat
