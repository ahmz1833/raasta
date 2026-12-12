export const codeLines = ["// راه‌اندازی", 'const message = "سلام";', "  run(message);", ""];
export const nestedCode = [
  "---",
  "title: راهنما",
  "---",
  "",
  "> [!tip] نمونه",
  ">",
  "> 1. برای اجرا",
  ">",
  ">    ```ts",
  ...codeLines.map((line) => ">    " + line),
  ">    ```",
].join("\n");
