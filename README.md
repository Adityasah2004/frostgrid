# Frostgrid

**[Try it in your browser](https://adityasah2004.github.io/frostgrid/)**

Frosted glass widgets for the GNOME desktop: clocks, weather, music, lyrics, tasks, habits and more on a grid you arrange yourself.

> **Frostgrid is a modified version of [Gridgets](https://github.com/rebatnaath/gridgets) by rebatnaath**, based on v0.9.5-beta and changed in December 2026. It is a separate project: please report problems with it here, not to the Gridgets author.

![Frostgrid on a GNOME desktop](github/preview.png)

| GitHub activity, tasks and moon | Batteries and screen time | System, storage, countdown, clock and notes |
|---|---|---|
| ![GitHub activity, tasks and moon cards](github/cards-activity.png) | ![Batteries and screen time cards](github/cards-devices.png) | ![System, storage, countdown, clock and notes cards](github/cards-system.png) |

## What's new compared with Gridgets

### Look

- **Frosted glass.** Each card shows a blurred piece of the wallpaper behind it. The blur is made once per wallpaper, not on every frame. You can switch it off.
- **Style per card.** Right-click a card to set its colours, transparency and corner radius.
- **Wallpaper colours.** Optionally take the accent colour from your wallpaper.
- **Content that fits.** Cards lay themselves out again for their width and height, whether small, wide, tall or large.
- **Picture fit.** Auto, Fill, Fill and Keep Top, Fit or Stretch for image cards.

### Arranging

- **Corner resize.** Drag the corner of any card. Cards in the way move aside.
- **Guides.** Lines appear when a card lines up with its neighbours.
- **Tidy Up.** Closes the gaps between cards without rearranging them.
- **Stacks.** Hold one card over another to stack them, then scroll to flip through. A stack can also turn by itself, from every 10 seconds to every hour.
- **Lock Layout.** Stops cards from being moved or resized by accident.
- **Undo and redo.** In the right-click menu, for the last 40 changes.

### Everyday use

- **Layouts.** Save different sets of cards and switch between them by hand, or have one start at a set time each day.
- **Peek.** Hold `Super`+`G` to see the cards over your open windows, or tap it to keep them up until `Esc` or a click. You can change the shortcut.
- **Hide Behind Windows.** Cards fade out while a window is open on that screen.
- **Backup and restore.** One file holds your cards, layouts, colours, and what you wrote in notes, habits and countdowns.

### New cards

| | | |
|---|---|---|
| ![Analog clock](assets/thumbnails/cards/analog-clock.png)<br>**Analog Clock**: a face with a sweeping second hand | ![Mond clock](assets/thumbnails/cards/mond.png)<br>**Mond**: weekday, date and time straight on the wallpaper | ![Up next](assets/thumbnails/cards/up-next.png)<br>**Up Next**: your next events and the time left |
| ![Batteries](assets/thumbnails/cards/batteries.png)<br>**Batteries**: laptop, headphones and other Bluetooth devices | ![Activity rings](assets/thumbnails/cards/rings.png)<br>**Activity Rings**: processor, memory and disk | ![Storage](assets/thumbnails/cards/storage.png)<br>**Storage**: free space here and on plugged-in drives |
| ![Lyrics](assets/thumbnails/cards/lyrics.png)<br>**Lyrics**: the playing song, line by line | ![Volume and brightness](assets/thumbnails/cards/controls.png)<br>**Volume & Brightness**: two big sliders, plus one per app on taller cards | ![Habits](assets/thumbnails/cards/habits.png)<br>**Habits**: tick off each day and keep a streak |
| ![Timer](assets/thumbnails/cards/timer.png)<br>**Timer**: get a notification at the end | ![Stopwatch](assets/thumbnails/cards/stopwatch.png)<br>**Stopwatch**: start, pause and reset | ![Countdown](assets/thumbnails/cards/countdown.png)<br>**Countdown**: days left until a date |
| ![Moon](assets/thumbnails/cards/moon.png)<br>**Moon**: tonight's moon, next full and new | ![On this day](assets/thumbnails/cards/today.png)<br>**On This Day**: events in history from Wikipedia | |

### Carried over from Gridgets

Weather, music, world clock, calendars, notes, tasks, clipboard history, Pomodoro, system monitor, network speed, screen time, app launcher, GitHub activity, RSS, quotes, mood, sunrise and sunset, images and slideshows. Many of these were reworked to match the new look.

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
- **The Mond clock** brings its own fonts, Frostgrid Display and Quicksand, so there is nothing to install. If you have Anurati, it uses that for the weekday.
- **Isle:** the Tasks and Up Next cards can read from the Isle desktop app. That link was written against a customised copy of Isle and may not work with the standard one.
- **Online services:** some cards fetch data from the internet, including Open-Meteo (weather), LRCLIB (lyrics), Wikipedia (on this day) and GitHub (activity, quotes).

## License

[GNU General Public License v3.0](LICENSE), the same as Gridgets.

## Credits

- [Gridgets](https://github.com/rebatnaath/gridgets) by rebatnaath (GPL-3.0): the extension this is built on.
- [Grid Desktop](https://github.com/pelach/grid-desktop) by pelach (GPL-3.0): the moon picture and the lyrics lookup.
- [Meteocons](https://github.com/basmilius/meteocons) by basmilius (MIT): weather icons.
- [SVG Repo](https://www.svgrepo.com/): vector icons.
- [Quicksand](https://github.com/andrew-paglinawan/QuicksandFamily) (OFL): the Mond clock's date and time.
- [Adwaita Sans](https://gitlab.gnome.org/GNOME/adwaita-fonts) (OFL): the website's typeface.
- The Mond skin for Rainmeter: inspiration for the Mond clock. No files from it are included.
