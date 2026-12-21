# Japan Map — Ramen, Curry, Cafes & Shops

Mobile-first interactive map of **283** verified spots across Japan (ramen, curry, cafes, eats & izakaya, shopping).

**Live:** [https://profrmn.github.io/japan-map/](https://profrmn.github.io/japan-map/)

## Features

- Full-bleed Leaflet map with Google Street tiles (Esri / OSM switcher)
- Map / List toggle on mobile; 400px sidebar + map on desktop
- Category, ramen style, source, region, and prefecture filters
- Pin popups with photo lightbox, directions, Tabelog / Instagram / website links
- GitHub Pages deploy via `.github/workflows/pages.yml`

## Local development

```bash
npm install
npm run dev
```

Build for GitHub Pages (`base: /japan-map/`):

```bash
npm run build
npm run preview
```

## Data

- `public/shops.json` — all spot records
- `public/photos/<id>.jpg` — one photo per spot
