# AI Ethics, Transparency & Systemic Demands

> **Project Website:** [didxa.org](https://didxa.org/) (English) · [didxa.org/es/](https://didxa.org/es/) (Español) · [Versión en Español](es/ai-ethics.md)

**Didxa** was built with the coding assistance of AI tools—primarily **Google Gemini** (and occasionally other AI coding assistants).

Using tools built by major technology companies while demanding strict global regulation of that same industry is an acknowledged, imperfect compromise—not an endorsement. The harms are real and urgent: unchecked energy and freshwater draw, unconsented scraping of human labor, displacement of creative and technical workers, and a reckless race toward systems no one knows how to control. Individual abstinence alone does not replace public law, and transparency about our own tools goes hand in hand with advocating for binding structural guardrails and maintaining verifiable limits on our work.

## What We Demand From AI Companies & Regulators

The heaviest responsibility belongs to the companies building frontier models and the governments failing to regulate them. We advocate for the following binding standards:

1. **Ban the pursuit of Artificial Superintelligence (ASI) and autonomous self-improving systems.** No private corporation has the democratic mandate, technical capability, or safety proof to build superhuman, recursively self-improving intelligence. The race toward speculative superintelligence is already driving massive energy and water expansion and reckless deployment today while gambling with unchecked long-term risk—it should be legally prohibited rather than treated as inevitable.
2. **Enforce binding government accountability, oversight, and global regulation.** Competitive market dynamics make meaningful self-regulation impossible: private companies locked in a race for market dominance cannot and will not restrain themselves while rivals push forward. Governments must step in—and be held accountable by the public—to regulate and control the AI industry on a global scale through enforceable national laws, coordinated international treaties, independent audits, and real legal penalties.
3. **Prohibit automated warfare, mass surveillance, and deceptive impersonation.** Ban the deployment of AI in autonomous military targeting systems, population-scale biometric or behavioral surveillance, and synthetic personas designed to deceive voters, patients, or the public.
4. **Mandate auditable environmental reporting and hard resource caps.** Require AI providers to publish facility-level electricity, freshwater consumption, and lifecycle emissions (for both training and inference), and require verifiable clean-energy additions and local community consent before new data centers can be built—never offloading utility hikes or water stress onto surrounding communities.
5. **Enforce opt-in consent and fair compensation for training data.** End scrape-first extraction from writers, artists, journalists, open-source maintainers, and community archives. Training on human work must require explicit opt-in licensing, dataset provenance, and real compensation.
6. **Protect workers, whistleblowers, and those harmed by AI systems.** Guarantee collective bargaining and anti-displacement protections for creative and technical workers, enact strong legal whistleblower protections inside AI labs, and enforce strict legal liability when AI systems cause real-world harm.

## Our Hard Red Lines for Didxa

- **Code & infrastructure assistance—not creative replacement.** AI coding tools were used to build and maintain software infrastructure—along with basic code-generated UI assets such as icons, favicons, preview cards, and diagrams—that would otherwise be outside an independent creator's technical or financial reach. We do not use generative image or music diffusion models trained to imitate artists' styles, synthetic photography, or unreviewed filler content, nor do we use AI to replace human collaborators we have the budget to hire.
- **Zero runtime AI by architecture.** Didxa ships no chatbots, no AI summaries, and no model API calls. Every published site compiles down to lightweight, static HTML and CSS—keeping ongoing energy use minimal and independent of any AI provider.
- **Zero lock-in, full exit ramp.** Didxa is open-source software operating on plain Markdown, HTML, and CSS. Anyone can fork, audit, build, and maintain Didxa forever with **zero AI** and zero vendor dependency.
- **Strict privacy for non-public data.** We never paste private messages, confidential information, or non-public third-party work into commercial AI tools without permission.

## Recommendations for Independent Creators & Publishers

If you build or publish independently, we encourage adopting practical habits that minimize harm without ceding the open web to corporate platforms:

- **Disclose specifically—including exceptions.** State which tool was used, which layer it touched (tooling/code vs. procedural visuals/audio vs. editing), and where your hard "never" lines sit. If an interactive room, prototype, or asset was AI-assisted, name it plainly.
- **Keep AI out of runtime.** Prefer static, lightweight publishing over sites that burn ongoing inference compute on every page load.
- **Minimize unnecessary compute.** Reach for deterministic local tools (compilers, linters, formatters, static checks) first, avoid high-energy generative image/video workflows, and avoid runaway automated AI loops.
- **Protect consent upstream and downstream.** Never feed someone else's writing, art, or personal story into an AI model without explicit informed consent, and block unauthorized AI training crawlers via `robots.txt` where appropriate.
- **Invest in humans whenever you can.** Treat AI tooling as a temporary scaffold, not a substitute for paying artists, musicians, editors, translators, and engineers as soon as resources allow.
