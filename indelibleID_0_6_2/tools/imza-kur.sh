#!/data/data/com.termux/files/usr/bin/bash
# Imza anahtarini bir kez uretir ve GitHub gizli degiskenlerine yukler. Repo klasorunde calistir.
set -e
command -v keytool >/dev/null || pkg install -y openjdk-17
DIR="$HOME/indelibleID-imza"; mkdir -p "$DIR"
if [ ! -f "$DIR/release.keystore" ]; then
  head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$DIR/sifre.txt"
  P=$(cat "$DIR/sifre.txt")
  keytool -genkeypair -keystore "$DIR/release.keystore" -alias indelibleid -keyalg RSA -keysize 2048 \
    -validity 10000 -storepass "$P" -keypass "$P" -dname "CN=indelibleID"
fi
P=$(cat "$DIR/sifre.txt")
base64 -w0 "$DIR/release.keystore" | gh secret set ANDROID_KEYSTORE_BASE64
gh secret set ANDROID_KEYSTORE_PASSWORD -b "$P"
gh secret set ANDROID_KEY_PASSWORD -b "$P"
gh secret set ANDROID_KEY_ALIAS -b indelibleid
cp -r "$DIR" "$HOME/storage/downloads/" 2>/dev/null || true
echo "Imza hazir. indelibleID-imza klasorunu guvenli bir yere yedekle, kimseyle paylasma."
