# NixOS 26.05. Keep the Go and Node versions in CI in sync with this pin.
let
  nixpkgs = builtins.fetchTarball {
    url = "https://github.com/NixOS/nixpkgs/archive/d2459b10f99a84d4807eb2be29a0bb2ff2330323.tar.gz";
    sha256 = "0b151h5arc4x3h3q60p8si45d0f331wm6s2r11pg6hdl835hgg56";
  };
  pkgs = import nixpkgs { config = {}; overlays = []; };
in
pkgs.mkShell {
  # mkShell includes the native C compiler required by go-sqlite3.
  packages = with pkgs; [
    go_1_26
    nodejs_24
    gnumake
    gitMinimal
    sqlite
    cacert
  ];

  CGO_ENABLED = "1";
  GOTOOLCHAIN = "local";
}
