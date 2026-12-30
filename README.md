# Frostgrid

Frosted glass widgets for the GNOME desktop: clocks, weather, music, lyrics, tasks, habits and more on a grid you arrange yourself.

> **Frostgrid is a modified version of [Gridgets](https://github.com/rebatnaath/gridgets) by rebatnaath**, based on v0.9.5-beta and changed in December 2026. It is a separate project: please report problems with it here, not to the Gridgets author.

| | | |
|---|---|---|
| ![Analog clock](assets/thumbnails/cards/analog-clock.png) | ![Activity rings](assets/thumbnails/cards/rings.png) | ![Moon](assets/thumbnails/cards/moon.png) |
| ![Batteries](assets/thumbnails/cards/batteries.png) | ![Up next](assets/thumbnails/cards/up-next.png) | ![Timer](assets/thumbnails/cards/timer.png) |

## What it adds to Gridgets

- **Frosted glass** cards, which you can turn off.
- **New cards:** analog clock, Mond-style clock, batteries, up next, lyrics, volume and brightness, activity rings, storage, habits, timer, stopwatch, countdown, moon and on this day.
- **Any shape:** drag a corner and the content refits to the card's width and height.
- **Stacks:** put several cards in one spot and flip through them, by hand or on a timer.
- **Layouts:** save arrangements and switch between them.
- **Peek:** hold `Super`+`G` to bring the cards up over your windows, or tap it to keep them there.
- **Style:** per-card styling and an accent colour taken from your wallpaper.
- **Undo and backup** for your setup, plus guides and tidy-up for lining cards up.

The original Gridgets widgets are still here, some of them redesigned.

## Install

Frostgrid's metadata lists GNOME Shell 45 to 50.

```bash
git clone --depth 1 https://github.com/Adityasah2004/frostgrid.git \
  ~/.local/share/gnome-shell/extensions/frostgrid@adityasah2004.github.io
```

Log out and back in, then:

```bash
gnome-extensions enable frostgrid@adityasah2004.github.io
```

**Coming from Gridgets?** Disable it first (`gnome-extensions disable gridgets@rebatnaath.github.com`). Frostgrid uses the same settings and data folder, so your cards carry over. Don't run both at once.

## Good to know

- **Weather** starts on London. Set your own city in the extension's settings.
- **The Mond clock** looks best with the Anurati and Quicksand fonts. They are not included, so install them yourself; without them it falls back to another font.
- **Isle:** the Tasks and Up Next cards can read from the Isle desktop app. That link was written against a customised copy of Isle and may not work with the standard one.
- **Online services:** some cards fetch data from the internet, including Open-Meteo (weather), LRCLIB (lyrics), Wikipedia (on this day) and GitHub (activity, quotes).

## License

[GNU General Public License v3.0](LICENSE), the same as Gridgets.

## Credits

- [Gridgets](https://github.com/rebatnaath/gridgets) by rebatnaath (GPL-3.0): the extension this is built on.
- [Grid Desktop](https://github.com/pelach/grid-desktop) by pelach (GPL-3.0): the moon picture and the lyrics lookup.
- [Meteocons](https://github.com/basmilius/meteocons) by basmilius (MIT): weather icons.
- [SVG Repo](https://www.svgrepo.com/): vector icons.
- The Mond skin for Rainmeter: inspiration for the Mond clock. No files from it are included.
