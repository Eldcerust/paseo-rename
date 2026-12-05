# Gates: Auto rename does not rename the chat

OWNS: client/jobs.ts, client/jobs.test.ts, server/retitle.ts, server/retitle.test.ts, server/project-apply.ts, shared/failure.ts, shared/trace.ts

Scope: the Chat titles plugin (`paseo-rename`) installed on this machine. Request: "it didn't rename shit — fix it."

- [x] G1: pressing Rename writes a new title for the person's own chat
  CHECK: node scratch/live-gate.mjs
  EXPECT: "status":"renamed"
  EVIDENCE: automatic-evidence=v1; definition-sha256=ea623eb5266ef7304127b5b76135933e81f61dc9f323112831c34a6517524980; exit=0; EXPECT=matched; output-sha256=4eeac007c9de4c640d77b0b376163982f86fcc11e88ed81a0b123438290efda3; output-bytes=2216; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\Alvin\Documents\Personal\Random\paseo-chat-title; path=f0465116612c/72 entries

- [x] G2: the suite and the type checker agree with every change on this branch
  CHECK: cmd /c "npx tsc --noEmit && npx vitest run"
  EXPECT: /Tests .* passed/
  EVIDENCE: automatic-evidence=v1; definition-sha256=93af51d9aba071d73b073557a4326551397ad4635f0cc02b77793de335ba6d97; exit=0; EXPECT=matched; output-sha256=699921f2939bf1ffc457bfceb49251ee60b1b035c2650501f5b7ee42f6d3b552; output-bytes=14209; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\Alvin\Documents\Personal\Random\paseo-chat-title; path=f0465116612c/72 entries

- [x] G3: the installed plugin runs exactly the committed source
  CHECK: node scratch/compare-installed.mjs
  EXPECT: IDENTICAL
  EVIDENCE: automatic-evidence=v1; definition-sha256=20b579349dac59e27400f0a703e1bbea9307ee9c37aaf8c1bc12d37379d2729b; exit=0; EXPECT=matched; output-sha256=74c40e1d6a398b7d3c86226ce54f2f6dfefc1a7446cb15f6692a4a2acb194326; output-bytes=19; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\Alvin\Documents\Personal\Random\paseo-chat-title; path=f0465116612c/72 entries

- [x] G4: every fix carries a test that fails without it
  CHECK: cmd /c "npx vitest run client/jobs.test.ts server/retitle.test.ts"
  EXPECT: /Tests .* passed/
  EVIDENCE: automatic-evidence=v1; definition-sha256=0fac3324040c1c7c61fcac0f19bc08197fe4a5da04f002af365f3018d71b2b20; exit=0; EXPECT=matched; output-sha256=03efe25522a499097c6f198202fc907633bcc42d857b9a8411f45258c2e6a5d3; output-bytes=1138; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\Alvin\Documents\Personal\Random\paseo-chat-title; path=f0465116612c/72 entries

- [x] G5: the fixes are on the delivered branch
  CHECK: git log --oneline -1 origin/fix/undefined-in-auto-rename
  EXPECT: aa45f59
  EVIDENCE: automatic-evidence=v1; definition-sha256=bfa381d18dedefe6c114f13bfb8a60b4c3ceab88c6b08f115797bea4f8989279; exit=0; EXPECT=matched; output-sha256=b26f252fdfc70d98f9bb53986a6b30cdc0ce8cd1d639f88e704217e034e769a0; output-bytes=85; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\Alvin\Documents\Personal\Random\paseo-chat-title; path=f0465116612c/72 entries
