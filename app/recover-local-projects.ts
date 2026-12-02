import { openProjects } from "./projects.js";

const [option, email, ...extra] = process.argv.slice(2);
if (option !== "--email" || !email?.trim() || extra.length) {
  console.error("Usage: npm run recover-local-projects -- --email your-account@example.com");
  process.exitCode = 1;
} else {
  let workspace: ReturnType<typeof openProjects> | undefined;
  try {
    workspace = openProjects();
    const recovered = workspace.recoverLocalProjects(email);
    if (recovered === null) {
      console.error("That account does not exist in this local workspace. Sign up here first.");
      process.exitCode = 1;
    } else {
      console.log(`Recovered ${recovered} local project(s). Refresh My Videos in the selected account.`);
    }
  } catch {
    console.error("Could not recover local projects. Check the configured SQLite workspace and try again.");
    process.exitCode = 1;
  } finally {
    workspace?.close();
  }
}
