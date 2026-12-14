---
title: Lista Casa — plan (v1 built 14.12.2026)
date: 2026-12-14
tags: [perso, tech, apps]
---

# Lista Casa — plan

Name **Lista Casa**. Repo `lista_casa`, id `/lista_casa/`, folder `lista-casa`.

## The idea

The shopping list from [Lista](../lista/README.md), shown live on an old phone or tablet that stays at home (on the fridge or a stand), so anyone at home can see what's on the list.

## Decisions so far (14.12.2026)

- **Separate app, option A.** Lista stays as it is: fully offline, nothing sent anywhere. Lista Home is a copy of Lista with sending added, installed on **both** devices:
  - on the user's phone: used as the shopping list (same look and features as Lista);
  - on the old device: switched to **"Home screen" mode** (big, read-only, always on).
  - On first opening, it can copy the list, areas and suggestions from Lista (same site, so it can read `lista-v1`).
  - Option B (Lista gets a "send" switch + a display-only app) rejected: changes Lista, two apps to maintain, makes two-way much harder later.
- **One-way.** Only the phone sends; the home screen only shows. Two-way (adding/ticking on the home screen) can be added later, with a "last changed" time per item to merge changes.
- **How it travels:** like Barattolo. Free public **ntfy.sh** mailbox, no account, nothing for the user to set up. Every change sends the **whole list**, locked on the phone (AES-GCM; key only in the pairing QR code). The home screen checks every ~30 s and keeps the last list; if it was off, the next change brings it up to date (unlike Barattolo, nothing gets lost). Offline changes wait and go out when back online. Must fit ntfy's message size (under ~3,900 characters after locking; compress if needed, as in Barattolo).
- **Pairing once by QR code:** phone → Menu → Home screen → Show QR code; old device → "This is the home screen" → scan. "Forget home screen" on either side (also makes a new key when pairing again).
- **Home screen:** big text grouped by area, read only, "updated N min ago" line, keeps the last list when Wi-Fi drops. Leave room for more "cards" later (a home board: family notes, reminders, photos, weather).
- **Privacy note in the app:** pairing is optional; without it Lista Home sends nothing. Explain in the menu, as in Barattolo.

## Risks (explained to the user)

- No way into the home Wi-Fi: both devices only reach out to ntfy.sh; nothing listens, no router changes.
- ntfy sees only locked text, plus timing and internet addresses. Fake or junk messages are ignored (no key). If the QR is photographed by someone: forget and pair again.
- Real risks: the old device itself (old, unpatched) and the user's GitHub account (turn on 2FA). ntfy.sh closing would only stop updates.

## The old device (the user prepares it)

1. Back up, then factory reset if it holds old personal things.
2. Sign in with a **new, dedicated, empty Google account** (not the user's own), so Chrome and security updates keep coming.
3. Update Play Store apps (Chrome) and the system.
4. Guest Wi-Fi if the router has one.
5. Install **Home Connect** (Bosch/Siemens appliances) and log in — option 1, no integration in our apps for now.
6. Developer options → **Stay awake** (tap Build number 7 times to unlock them).
7. Brightness low–medium, notifications off, nothing else installed.

## Several phones (asked 14.12.2026, not decided)

- **Several screens watching one list:** easy. Every device that scans the same QR code gets the same key and channel, so more home screens, or a partner's phone in read-only mode, can follow the user's list.
- **Several phones changing one list** (e.g. the user and a partner both adding): that's the two-way problem. Each phone sends the whole list, so without merging the last sender would overwrite the others. Needs a "last changed" time per item and merging. Design the message format so this can be added later.
- Plan for v1: one sender (the user's phone); keep the pairing able to add more devices with the same QR code.

## Later ideas (not decided)

- Home board with several cards (notes from the phone, Tempo/Habits reminders, photos, weather).
- Home Connect status on our board (official developer API, needs the user's Home Connect login and their cloud) or via Home Assistant.
- Real home automation (lights, plugs, sensors): Home Assistant on a Raspberry Pi, old device as wall screen. Bigger project; only if the user wants control, not just information.

## Next steps

1. ✅ User gets the old device ready (dedicated Google account set up 14.12.2026).
2. ✅ Name: **Lista Casa** (repo `lista_casa`, id `/lista_casa/`).
3. ✅ Home-screen layout: **A, notepad page** with big writing, grouped by area, "N things · updated N min ago" at the bottom; bought items hidden. (B, area cards, rejected.)
4. ✅ Icon A: Lista's notepad icon with a red house badge.
5. ✅ v1 built and tested 14.12.2026. Build with the phone-apps skill, reusing Lista (`../lista/`) and Barattolo's ntfy, lock and QR code (`../barattolo/app.js`, `qrcode.min.js`).
