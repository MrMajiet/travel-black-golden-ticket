---
name: Zod codegen compatibility
description: Orval’s generated Zod helpers must match the workspace’s installed Zod major version.
---

The workspace uses Zod 3. When Orval emits Zod 4-only standalone helpers such as `zod.int()` or `zod.email()`, the generated library typecheck fails even though code generation succeeds.

**Why:** The generated validator package is shared by the API server and all frontend packages, so a spec change can break the whole workspace at the generated-code boundary.

**How to apply:** Keep generated schemas compatible with the installed Zod major, or intentionally upgrade and migrate every consumer. For this project, integer-like API fields are represented as numbers in OpenAPI and email format validation is handled as a string boundary until a workspace-wide Zod upgrade is chosen.