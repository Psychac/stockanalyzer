# Advofin design

The chosen look, and the files to carry on designing from any computer. Every price in here is a sample.

- `canvas/`: every screen as one HTML file, plus `canvas.json`, which places them on the canvas. **`Final*` is the chosen style**; the rest are the options it came from.
- `tools/draw.py`: draws all the screens except round 1. `tools/shot.mjs`: measures them and takes pictures.

## See it

- Open any file in `canvas/` in a browser. It works on its own (fonts need a connection).
- Or open the canvas [Advofin design options](https://claude.ai/artifact/9SMiMK8RsdwVVkB9uxvUJv), page "Final", signed in to the owner's Claude account.

| Screen | Light | Dark |
| --- | --- | --- |
| Markets | [FinalHome2](canvas/FinalHome2.dc.html) | [FinalDarkHome2](canvas/FinalDarkHome2.dc.html) |
| Stock page | [FinalStock2](canvas/FinalStock2.dc.html) | [FinalDarkStock2](canvas/FinalDarkStock2.dc.html) |
| Swing | [FinalSwing2](canvas/FinalSwing2.dc.html) | [FinalDarkSwing2](canvas/FinalDarkSwing2.dc.html) |
| More | [FinalMore2](canvas/FinalMore2.dc.html) | [FinalDarkMore2](canvas/FinalDarkMore2.dc.html) |
| Desktop | [FinalDesktop2](canvas/FinalDesktop2.dc.html) | [FinalDarkDesktop2](canvas/FinalDarkDesktop2.dc.html) |

## Style

Light and dark follow the phone's setting. Font: Geist, weights 400, 500, 600 and 700, with tabular numbers.

| Colour | Light | Dark | Used for |
| --- | --- | --- | --- |
| Background | `#f5f5f3` | `#0f1012` | The page |
| Panel | `#ffffff` | `#1a1c1f` | Cards, navigation, fields |
| Soft | `#ebebe7` | `#26292d` | Chips, icon and score backgrounds |
| Line | `#e3e3df` | `#2c2f33` | Chart gridlines only |
| Text | `#15171a` | `#f3f3f0` | Text; also the fill of the selected item and main button |
| Text on fill | `#ffffff` | `#0f1012` | Text on that fill |
| Quiet text | `#5b6068` | `#a0a4aa` | Labels, notes, dates |
| Up | `#0a7544` | `#3fd08f` | Rises, targets, passed checks |
| Down | `#b93329` | `#ff8080` | Falls, stops, failed checks |
| Needs you | `#fbf4dd` | `#26231b` | Background of the one card for a stock that needs you |
| Needs you, label | `#7d5600` | `#e9c46a` | Its label and arrow |

| Text | Size and weight |
| --- | --- |
| Price on the stock page | 40, 600 |
| Screen title | 25 to 28, 600 |
| The plan | 22, 600 |
| Card title | 18, 600 |
| Stock name, price in a list | 16, 600 |
| Body | 15, 400 |
| Notes and labels | 13 |

Corners: cards 18, chips and round buttons fully round, change chips 7. Card padding 18, gap between cards 12, screen edge 16.

## Rules

1. Cards are separated by space, never by ruled lines or borders.
2. Colour means up, down or "needs you". Everything else is black, white and grey.
3. The "needs you" card appears only when a stock has an open entry or needs action, and is absent otherwise. It is a tint, never a solid yellow block. The whole card opens the stock.
4. Each stock in a list has a one-line note in plain words. It is bold only when an entry is open.
5. The plan is a sentence: "Buy 277 shares near ₹392. Get out below ₹374. Aim for ₹428, then ₹446." Cost and possible loss follow underneath.
6. A change is a small chip; the bigger the move, the stronger its colour, up to 3%. The sign is always shown, so colour is never the only clue.
7. Titles say what happened ("6 stocks are pulling back in an uptrend"), not the name of the screen.
8. Touch targets are at least 44 px and text contrast at least 4.5 to 1.
9. Navigation is Markets, Swing, More. Portfolio joins in Phase 4. On a desktop the list and the stock sit side by side.

## Carry on designing

`draw.py` needs Python 3.12 or later and `shot.mjs` needs Node 22 or later and Chrome (set `CHROME` to its path if it is not in the usual Windows place). From `docs/design/tools`:

```
python draw.py                     # draws the screens; prints LOW if a text colour is too faint
node shot.mjs <folder> measure     # saves screen heights; run draw.py again after it
node shot.mjs <folder>             # pictures of every screen, light and dark
```

- Change the final style in `draw.py`: colours are in the `T('mix', …)` lines and `hint`.
- `draw.py` rewrites every file ending in `2.dc.html`. To design by hand, use another file name and add it to `canvas.json`; it is then left alone.
- To update the online canvas, ask Claude to put the files from `canvas/` into that artifact under `project/`. It must read the current version first, so changes made on the canvas are not lost.
- This repository is public: sample data only, never real holdings.
