# Yable demo assets

Archivo (including its width axis) and IBM Plex Mono are served locally by Next Font under the SIL Open Font License 1.1. See the licenses for [Archivo](https://github.com/google/fonts/blob/main/ofl/archivo/OFL.txt) and [IBM Plex Mono](https://github.com/google/fonts/blob/main/ofl/ibmplexmono/OFL.txt). The Y mark and control icons were drawn for this site.

## Electricity data

Ember, [Yearly Electricity Data](https://ember-energy.org/data/yearly-electricity-data/), [global CSV](https://files.ember-energy.org/public-downloads/generation/outputs/release_generation_yearly_global.csv), December 2026 release. Used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Ember's licensing statement](https://ember-energy.org/data/electricity-data-explorer/). No affiliation or endorsement.

- Retain rows marked “Country or economy” for 2000 through 2024. Use ISO 3 and continent as supplied, not regional aggregates. Convert generation from TWh to GWh by multiplying by 1,000 and rounding to the nearest GWh. Keep missing observations null.
- `src/app/gallery/history.ts` contains the resulting 5,192 country-years. The archive splits out 34,891 reported source observations, including reported zeros. The time pivot uses the annual total field directly.
- `src/app/electricity.ts` keeps the 194 economies reporting in 2024, their prior annual totals and 2023 solar generation. “Other” is the published total less fossil, nuclear, hydro, wind and solar generation where reported. It includes bioenergy, other renewables and any rounding remainder. The non-fossil share uses total less fossil generation. Trends show each economy on its own scale.
- Changes in the demo are local scenarios, not corrections to Ember data. Other examples are labeled as sample data.
