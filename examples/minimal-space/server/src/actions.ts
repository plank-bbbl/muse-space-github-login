import { createGitHubAuthActions } from "muse-space-github-login/space";
import * as schema from "./schema";

// Config (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET / GITHUB_REDIRECT_URI /
// SESSION_SECRET) is read from environment variables — see repo README.
export const Actions = {
  ...createGitHubAuthActions({ schema }),
};
