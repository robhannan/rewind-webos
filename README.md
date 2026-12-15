# Rewind

A Trakt screensaver for rooted LG webOS TVs. Rewind displays film and series artwork, watch anniversaries, favourites, viewing streaks and counter-scrolling poster walls. It switches to a dim clock and occasional memories after 30 minutes by default.

## Install

Tested on an LG CX running webOS 5.6.2 with Node 8 and Homebrew Channel 0.7.3. Rewind needs root and an LG QML screensaver. Do not run a second screensaver replacement alongside it.

1. In Homebrew Channel settings, add this repository URL.

   ```text
   https://github.com/robhannan/rewind-webos/releases/latest/download/apps.json
   ```

2. Install Rewind and open it from Home. You can also download the [release IPK](https://github.com/robhannan/rewind-webos/releases/latest/download/rewind.ipk).
3. Choose **Connect a Trakt account** and enter your [Trakt public app client ID](https://developer.trakt.tv/). Complete device approval at [trakt.tv/activate](https://trakt.tv/activate). If the TV already has the compatible tv-scrobbler installation, choose **Refresh memories** to reuse its current access token. The scrobbler remains responsible for refreshing that token.
4. After the first slides load, choose **Enable Rewind**, then **Preview screensaver**. Disable it before uninstalling. Use the remote arrows and OK or the pointer.

## Operation

The renderer runs under LG's existing screensaver app ID. An init hook mounts a replacement QML file in memory at boot. The stock file stays on disk. LG still decides when the screensaver starts. An active HDMI source may prevent that. An external helper such as Back to TV can launch the same app ID. Rewind does not grab input devices or simulate remote activity.

A Node 8 worker refreshes the deck roughly every six hours while enabled. It stores watch metadata, optional OAuth credentials and a rolling artwork cache under `/media/developer/rewind`. Artwork comes directly from Trakt. Cache target is 150 MiB with active slides protected. The current deck works offline. Dates before 2012 and likely bulk movie imports are excluded from dated captions. Recent episode captions cover the latest 250 episodes. Cast and series completion checks fill in over successive syncs. Favourites include explicit favourites and 10/10 ratings.

Automatic updates are opt-in. Once a day while enabled, the worker checks the latest GitHub release. It verifies an RSA signature over the app ID, version, URL and SHA-256 digest. When Rewind and the screensaver are closed it asks Homebrew Channel to download, verify and install a newer package. **Restore previous renderer** pins the previous QML and fonts and disables updates. This does not downgrade the installed settings app.

## Recovery

From root SSH, disable startup and remove Rewind's own mount with the following command.

```sh
cd /media/developer/apps/usr/palm/applications/io.github.robhannan.rewind
node manage.js disable
```

If the package has already been removed, delete only the Rewind hook at `/var/lib/webosbrew/init.d/84-rewind` and reboot to restore LG's screensaver. To erase local history and credentials, remove the Rewind data directory after disabling it. Leave other applications' tokens alone.

## Development

Use Node 22, the webOS CLI 3.2.6 and a Unix shell. Run `node tests/run.js` then `scripts/package.sh`. The resulting IPK is in `dist/`. To release, bump the app version and push its matching v-prefixed tag. The release workflow uses a dedicated REWIND_SIGNING_KEY Actions secret. Forks should replace the repository URLs and public key, then build their own trusted initial package.

Inspired by the reversible mount used in [webOSbrew Custom Screensaver](https://github.com/webosbrew/custom-screensaver). Cinzel and Libre Baskerville are distributed under their bundled OFL licences. Artwork and viewing history are fetched at runtime and excluded from this repository.
