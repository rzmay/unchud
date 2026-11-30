# Profiles, portfolio, and resumes

## Build from your own experience

Use **Applicant profile → Portfolio** to save projects, products, employment, research, education, and accomplishments. Store dates, skills, responsibilities, outcomes, links, supporting files, and original notes. **Organize notes locally** prepares editable fields for review. The career helper can propose a new record or edits to a named record. It requires approval before applying either change. Export a human-readable Markdown master record from **Portfolio**. The export is rebuilt from the current SQLite data each time.

Verified facts and reviewed portfolio entries are shared across job ranking, profile drafts, cover letters, application-answer drafts, and resume generation. Supporting attachments remain in the local library and can be previewed or exported separately.

## Link or create a professional profile

Open **Applicant profile → Profile sources** and choose **Link existing account** or **Create new account**. For a new profile, choose a platform and draft from your verified experience. Review and edit the headline and bios, and choose or import a local picture if useful. On GitHub, LinkedIn, and Handshake, **Continue** opens the platform in your browser. Complete signup, required consent, verification, and publication there. Enter the resulting profile URL and confirm ownership in Unchud. Unchud leaves authentication in the platform browser and currently refreshes only supported public sources.

### Use your writing style

Paste posts you authored on your professional platforms, separated by a blank line. Under **Add a sent email sample**, paste an email you wrote or opt in to sampling recent work-related messages from a read-only Gmail connection. Unchud strips common quoted replies and contact markers before sending the plain text to the local model. Review and save the reusable traits. Raw samples are used for the current analysis. The saved traits are editable and removable. Profile drafting uses these traits by default when they exist, and resume generation uses them when selected.

To set up Google, choose **Use OAuth client file** under Gmail or Calendar in **Settings → Permissions and accounts**. The file picker accepts the JSON exported for a Google Desktop OAuth client. The app parses the file in the main process. It stores credentials with the granted connection through the existing Keychain-backed vault. [Google setup](google.md)

## Preview and export a resume

1. In **Resumes → Generate and export**, open **RenderCV setup** and install the renderer if needed. On Apple Silicon, setup verifies a pinned uv release and installs a private managed Python and the pinned RenderCV environment. The install is separate from your global Python tools.
2. Enter your name, target, optional job description or public HTTPS listing, emphasis, exclusions, and page count. A listing URL can be retrieved when local-model selection is enabled and no pasted text is supplied. Paste the description for unsupported sites or URLs that require authentication.
3. Choose an upstream template and preview it in the system PDF viewer. The academic preset uses Classic with the research and education sections represented in the underlying record.
4. Choose an optional original resume style reference. Unchud reads common paper sizes and recognizes several first-page PDF font families without extracting resume text. It also reads format cues from editable LaTeX sources. Notes added to an original can guide supported accents, layout density, evidence order, and result emphasis. The selected template still controls the rendered font, and style reproduction is approximate.
5. Generate and inspect the PDF. The result reports whether the actual page count matches your target. Refine the evidence, exclusions, or instructions and regenerate if needed. Export the PDF and optionally the editable RenderCV YAML. Every generation saves a separate variant.

The **Prepare resume** action on a campaign search result uses the same pipeline when the campaign allows modification. A campaign with modification disabled recommends an existing original. This step prepares local material for review. Application submission remains a separate workflow.

Unchud bundles RenderCV's required Typst Font Awesome package so the standard templates render offline after setup. PDF generation uses the upstream themes, validates the PDF, and records evidence IDs with each variant. Layout detection covers supported page size, density, and page-count checks. Review appearance and content before sharing. [RenderCV themes](https://docs.rendercv.com/user_guide/yaml_input_structure/design/) · [RenderCV ATS guidance](https://docs.rendercv.com/ats_compatibility/) · [Typst Font Awesome](https://typst.app/universe/package/fontawesome/0.6.0/)

![Resume generation and saved variants](images/resume-generator.png)

## Appearance and motion

The supplied Unchud icon is shared by the navigation branding and macOS package. Accent tokens carry its violet and ember colors through light and dark themes. On wide setup views, a small RZMPS/Three.js effect runs once using Eaz deceleration. It retains the last frame and disposes the active simulation and WebGL renderer. Motion preferences, the **Decorative particles** switch, and missing graphics acceleration fall back to a still interface. [RZMPS source and examples](https://github.com/rzmay/rzmps) · [Three.js](https://threejs.org/)

## Verification

Use `npm run test:e2e` for the native desktop flows. With RenderCV installed, run `npm run build`, then `node scripts/resume-smoke.mjs` to compile all six presets from synthetic data. Set `UNCHUD_RENDERCV` to an existing RenderCV 2.8 executable when testing outside the default project-local environment.
