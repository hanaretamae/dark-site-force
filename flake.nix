{
  description = "Dark Site Force development shell";

  # The channel tarball avoids cloning the whole nixpkgs repository.
  inputs.nixpkgs.url = "https://channels.nixos.org/nixpkgs-unstable/nixexprs.tar.zst";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      # Node.js and Info-ZIP zip are the runtime tools the build requires.
      # The browser tests use the Playwright browsers from nixpkgs, because the
      # ones `npx playwright install` downloads do not run on NixOS. The npm
      # playwright package must be the same version as playwright-driver.
      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = [ pkgs.nodejs_24 pkgs.zip ];
          PLAYWRIGHT_BROWSERS_PATH = pkgs.playwright-driver.browsers;
          PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
          PLAYWRIGHT_VERSION = pkgs.playwright-driver.version;
          shellHook = ''
            installed=$(node -p "require('./node_modules/playwright/package.json').version" 2>/dev/null)
            if [ -n "$installed" ] && [ "$installed" != "$PLAYWRIGHT_VERSION" ]; then
              echo "playwright $installed is installed; the browsers need $PLAYWRIGHT_VERSION." >&2
            fi
          '';
        };
      });
    };
}
