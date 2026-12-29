# Research authoring
The deployed editor at /NexGen-Air-Battlespace/research/editor/ provides guided and JSON forms for every catalog collection. New platform and mission records appear in the atlas after publication and deployment.

1. Choose a collection, open a record or create a new one. Guided forms remain editable even when fields are incomplete.
2. Browser-local drafts persist across reloads where local storage is available. Export a validated JSON copy for backup. Discard only removes the browser draft.
3. Validate schema, identifiers, and references against the bundled catalog. Source accuracy still requires human review.
4. Copy validated JSON; open the GitHub edit/create-file link and sign in to a repository-authorized account. For new files use the displayed filename. Verify existing file content for concurrent changes before pasting. Review and commit or propose a pull request.
5. Changes merged to main trigger the Pages build. Reload after deployment. Publish new sources before records that cite them.
6. To synchronize the SSD, check git status and fetch main before integrating reviewed commits. Uncommitted local changes must be preserved.

For local use from research-app: npm run editor:dev. Run npm test, npm run build -- --base=/NexGen-Air-Battlespace/research/ and npm run editor:build before publishing. The public app and editor share the same data schema.

This is a static browser editor, not an authenticated write API. GitHub handles authorization and commit review in its own interface. No GitHub tokens are collected or stored. Arbitrary website layout changes still require source-code editing.
