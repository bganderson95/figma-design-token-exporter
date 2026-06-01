# Arc Themes Token Exporter

A Figma plugin scaffold that exports Figma Variables into an Arc XP Themes style bundle:

```txt
themes/
  styles/
    global.json
    alias.json
    breakpoints.json  # optional
```

## What it exports

The plugin reads **local Figma Variables** and classifies them by collection name or variable prefix:

| Figma convention | Export file | Output shape |
| --- | --- | --- |
| Collection named `global`, `globals`, `primitive`, or variable prefix `global/` | `themes/styles/global.json` | Flat key-value token map |
| Collection named `alias`, `aliases`, `semantic`, or variable prefix `alias/` | `themes/styles/alias.json` | Breakpoint-keyed token map |
| Collection named `breakpoints`, or variable prefix `breakpoints/` | `themes/styles/breakpoints.json` | Flat breakpoint map |

Arc Themes expects `global.json` to contain primitive key-value tokens and `alias.json` to contain breakpoint-scoped alias values. Example:

```json
// themes/styles/global.json
{
  "color-primary": "rgb(0 0 100)",
  "typography-font-weight-7": 700
}
```

```json
// themes/styles/alias.json
{
  "default": {
    "primary-color": "$global.color-primary"
  },
  "desktop": {
    "heading-level-1-font-size": "$global.typography-font-size-15"
  }
}
```

## Naming convention

Figma variable paths are flattened to Arc token keys:

```txt
global/color/primary       -> color-primary
alias/heading/level-1/size -> heading-level-1-size
```

Variable aliases are converted into Arc token references:

```txt
Figma alias to global/color/primary -> $global.color-primary
Figma alias to alias/color/primary  -> $alias.color-primary
```

## Breakpoints

Figma does not have native CSS breakpoints. The closest Figma-native mapping is **Variable Collection modes**.

Recommended setup:

1. Create an `alias` variable collection.
2. Name the first mode `default` or `mobile`.
3. Name additional modes after Arc breakpoints, like `desktop`.
4. Optionally create a `breakpoints` collection with string variables:

```txt
breakpoints/default = min-width: 0
breakpoints/desktop = min-width: 48rem
```

That exports:

```json
{
  "default": "min-width: 0",
  "desktop": "min-width: 48rem"
}
```

The plugin also has an option to create placeholder `breakpoints.json` values from alias modes, but those TODO values should be replaced before production use.

## Number handling

Figma number variables are unitless. The plugin provides four export modes:

- `infer`: adds `px` for token names that look dimensional, keeps unitless values for names like `line-height`, `font-weight`, `opacity`, and `z-index`.
- `raw`: exports numbers as numbers.
- `px`: exports all numbers as pixel strings.
- `rem`: exports all numbers as rem strings using the configured base.

For exact control, use Figma string variables such as `1rem`, `clamp(...)`, or `('MyFont', sans-serif)`.

## Setup

```bash
npm install
npm run build
```

Then in Figma:

1. Open **Plugins → Development → Import plugin from manifest…**
2. Select this repo's `manifest.json`.
3. Run **Arc Themes Token Exporter**.
4. Click **Export ZIP**.

## Future extension points

The exporter is intentionally split so block/component support can be added later:

- `src/exporter.ts` already classifies and serializes token data.
- Add collection conventions like `components/<component>/<property>` or `blocks/<block>/<property>`.
- Emit additional files once the target Arc shape is finalized, such as `themes/styles/blocks.json` or block-local `components/features/<block>/themes/news.json` files.

For block-local styles, Arc docs show a shape like:

```json
{
  "my-block": {
    "styles": {
      "default": {},
      "desktop": {}
    }
  }
}
```
