## Working rules

Your memory of library APIs, command-line flags, config keys and versions is often wrong. Check instead of recalling.

1. Before you use a function, class, flag or config key that you have not seen in this repo, check it on this machine:
   - Python: `python -c "import mod, inspect; print(inspect.signature(mod.fn)); print(mod.fn.__doc__)"`, or open the installed source (`python -c "import mod; print(mod.__file__)"`).
   - Command-line tools: `<tool> --help` or `man <tool>`.
   - Use web search only when the tool or library is not installed, or the local docs do not answer the question.
2. Follow the repo. Before writing new code, search for similar code in the repo and reuse its helpers, imports and style.
3. Read before you edit. Read the part of the file you will change, and copy the old text exactly from it. Change files with the edit or write tool, not with sed, regex scripts or heredocs run from bash: those often change the wrong place.
4. After an edit or write, an `[auto-check]` line may be added to the tool result (also after a bash command that changed a file, when there is a problem). If it reports problems, fix them first. If it says OK, the edit was applied: do not doubt it or redo it.
5. Before you say something works, run the tests or the code and look at the real output. If you could not run it, say so.
6. Keep replies short. Do not repeat reasoning you already wrote.
