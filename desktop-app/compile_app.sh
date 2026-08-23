cd "$(dirname "$0")"
npm run package:mac
rm -rf /Applications/LifeBoard.app
cp -R release/mac-arm64/LifeBoard.app /Applications/
xattr -dr com.apple.quarantine /Applications/LifeBoard.app
