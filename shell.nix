# Development shell for building and releasing on NixOS.
# Node.js and Info-ZIP zip are the runtime tools the build requires.
{ pkgs ? import <nixpkgs> { } }:
pkgs.mkShell {
  packages = [ (pkgs.nodejs_24 or pkgs.nodejs) pkgs.zip ];
}
