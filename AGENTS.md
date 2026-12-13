## General guidance
Avoid adding external dependencies whenever practical.

## Code readability
- While the code is generated with AI, it should be written to be read by humans.
- Avoid one-letter variables, including in cycles and type generic arguments. Use domain names instead.
- Avoid nested ternaries.

## Code comments
Aim to have as few comments as possible.
Use plain, concise language. Avoid jargon and filler.
Keep comments short.

Avoid adding a comment that:
- explains something a reader can reasonably infer from the code
- explains behavior that is normally expected
- refers to work in progress or previous implementation

Keep a comment that:
- explains a non-obvious reason, constraint, or exception
- is required for API or tool, such as linter
