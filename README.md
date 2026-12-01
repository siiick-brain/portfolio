# portfolio

My portfolio website: https://siiick-brain.github.io/portfolio/

It's where I put the things I build. I'm an Informatics student, and most of what's here is cloud, security and data work. I'm also really into AI and keep picking up new stuff along the way.

## How I built it

The site is Astro, TypeScript and plain CSS. No UI framework and no animation library. The scroll effects are CSS only and turn off if you prefer reduced motion.

The project pages come from a small Node pipeline in `scripts/` that reads my project repos:

- `sync` lists my public repos through the GitHub API
- `select` lets me pick which ones go on the site (saved in `src/data/selection.json`)
- `enrich` clones each one into a temp folder and collects the README, test files, CI status and commit history. It also runs a secret scan before anything is published
- `skills` finds the tools each project actually uses
- `media` copies the screenshots I chose from each repo

Test counts, coverage and results on the site come from the projects themselves, not typed in by hand.

## Run it

```
npm install
npm run dev
```

To refresh the project data from GitHub (a token in `GITHUB_TOKEN` helps with rate limits):

```
npm run pipeline
```

## Tests

```
npm run test:unit
npm run build
npm run test:e2e
```

The unit tests cover the pipeline. The browser tests (Playwright) open every page at phone, tablet and desktop width and check for console errors, broken layouts, the project filters and that every project page has its write-up.

GitHub Actions builds the site, runs the tests and deploys to GitHub Pages on every push to `main`.
