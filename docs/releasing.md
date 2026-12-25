# Releasing

Publishing always needs the maintainer's decision. **A push to `main` can publish the website**:
Cloudflare builds `site/` from that branch.

1. Set the same version in `package.json`, `package-lock.json` and `public/manifest.json`.
2. Move the entries under "Unreleased" in the [changelog](../CHANGELOG.md) to that version.
3. Run `npm run package` and the browser suites from [testing](testing.md). The package is
   written to `.local/annotation-cast-<version>.zip`.
4. Load the unpacked ZIP in a fresh Chrome profile. Record, analyze and export one session.
5. Push the tag `v<version>`. The [release workflow](../.github/workflows/release.yml) checks
   the version, builds the package, records its build provenance and creates a **draft**
   release. Review the draft, then publish it.
6. Before `site/` changes reach `main`, set the effective date of the privacy policy to that
   day if its content changed. After the push, check that the Cloudflare build passed and the
   live pages are current. `npx wrangler deploy` is the manual fallback.
7. Submit the same ZIP to the [Chrome Web Store](chrome-web-store.md). Link the listing only
   after it has been approved.

Anyone can check that a downloaded package was built from this repository:

```sh
gh attestation verify annotation-cast-<version>.zip --repo mulkatz/annotation-cast
```

## Website

`site/` is static HTML and CSS without scripts, served at <https://annotation-cast.mulkatz.dev>
through Cloudflare (`wrangler.json`). `site/sample/` is a copy of the bundle that
`npm run test:report` writes to `.local/report-sample/bundle`. After a change to the report
format, copy it again and update the times quoted on the page.
