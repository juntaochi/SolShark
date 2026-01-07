---
description: Debug knowledge gap issues using latest documentation
---

# Debug Knowledge Gap Workflow

Use this workflow when encountering errors that might be caused by outdated knowledge, deprecated APIs, or old implementation patterns.

## Step 1: Identify the Problem Area

First, determine which technology/library is causing the issue:
- Read error messages carefully
- Identify the specific API, method, or pattern that's failing
- Note the library/framework name and version (check `package.json`, `Cargo.toml`, etc.)

## Step 2: Verify Current Documentation

Use Context7 MCP to check the latest official documentation:

```bash
# For each identified library/technology:
# 1. Resolve the library ID first
mcp_context7_resolve-library-id
  libraryName: [library name, e.g., "@coral-xyz/anchor", "framer-motion"]
  query: [describe what you're trying to do]

# 2. Query the documentation with specific questions
mcp_context7_query-docs
  libraryId: [from step 1]
  query: [specific question about the API/pattern causing issues]
```

**Important**: Do not call Context7 tools more than 3 times per library. Focus on targeted, specific queries.

## Step 3: Compare Old vs New

Analyze the differences:
- **Old implementation**: What pattern/API was used before?
- **Current best practice**: What does the latest documentation recommend?
- **Breaking changes**: Are there deprecated APIs or migration notes?
- **Version compatibility**: Does the current version match the documentation?

## Step 4: Identify Root Cause

Determine if this is a knowledge gap issue:
- ✅ **Knowledge Gap**: API changed, deprecated method, new best practice exists
- ❌ **Not Knowledge Gap**: Configuration issue, environment problem, logic bug

## Step 5: Implement Proper Fix

If it's a knowledge gap:

**DO**:
- Update code to use the current recommended API/pattern
- Update dependencies if needed (verify compatibility first)
- Follow the exact examples from latest documentation
- Add comments explaining why the new approach is used

**DON'T**:
- Use workarounds or patches for deprecated APIs
- Stick with old patterns "because they used to work"
- Mix old and new patterns inconsistently
- Skip reading migration guides

## Step 6: Verify the Fix

// turbo
```bash
# Run type checking
npm run type-check || npx tsc --noEmit

# Run tests
npm test

# Check build
npm run build
```

## Step 7: Document the Learning

Add a comment in the code or update documentation:
```
// Updated from [old pattern] to [new pattern]
// Reason: [brief explanation from docs]
// Reference: [documentation link if available]
```

## Common Knowledge Gap Scenarios

### Scenario A: Anchor Framework Updates
- Check for breaking changes between v0.29 and v0.30+
- Common issues: `bumps` access, account constraints, CPI syntax
- Always verify with Anchor docs via Context7

### Scenario B: React/Next.js Patterns
- Server vs Client Components (Next.js 13+)
- Hooks usage patterns
- Animation library updates (framer-motion, etc.)

### Scenario C: Solana Web3.js/SPL Updates
- Token program changes
- Transaction builder patterns
- Account structure changes

### Scenario D: TypeScript Type System
- Generic constraints
- Utility types
- Type narrowing patterns

## Example Usage

**Bad Approach (Workaround)**:
```typescript
// @ts-ignore - this is broken but ignoring it
oldDeprecatedAPI()
```

**Good Approach (Knowledge Gap Fix)**:
```typescript
// Updated to use new API as per v2.0 documentation
// The old `oldDeprecatedAPI()` was removed in favor of `newRecommendedAPI()`
// Reference: Context7 query on 2026-01-05
newRecommendedAPI({
  // proper parameters from latest docs
})
```

## Troubleshooting Tips

1. **If Context7 doesn't have the library**: Check the official GitHub repo, changelog, or migration guides
2. **If multiple solutions exist**: Choose the one that matches your version and use case
3. **If documentation is unclear**: Query Context7 with more specific examples or use cases
4. **If fix breaks other things**: You might have mixed old/new patterns - audit related code

## Prevention

To avoid future knowledge gap issues:
- Regularly check for dependency updates
- Review migration guides when upgrading major versions
- Use Context7 when implementing new features with unfamiliar APIs
- Prefer official documentation over outdated Stack Overflow answers
- Document version-specific decisions in code comments
