// PhotoKit can return English smart album names even with a Russian app bundle.
// Apply the same names to the album list and the selected album's navigation bar.
const fs = require('node:fs');
const path = require('node:path');

if (process.platform !== 'darwin') process.exit(0);

const picker = path.join(__dirname, '../node_modules/react-native-image-crop-picker/ios/QBImagePicker/QBImagePicker');
function replace(file, before, after) {
  const target = path.join(picker, file);
  const source = fs.readFileSync(target, 'utf8');
  if (source.includes(after)) return;
  if (!source.includes(before)) throw new Error('Проверьте локализацию после обновления QBImagePicker: ' + file);
  fs.writeFileSync(target, source.replace(before, after));
}

const marker = '#import <Photos/Photos.h>';
replace('QBImagePickerController.h', marker, marker + `

static inline NSString *UniverAlbumTitle(PHAssetCollection *album) {
    switch (album.assetCollectionSubtype) {
        case PHAssetCollectionSubtypeSmartAlbumUserLibrary: return @"Недавние";
        case PHAssetCollectionSubtypeSmartAlbumPanoramas: return @"Панорамы";
        case PHAssetCollectionSubtypeSmartAlbumVideos: return @"Видео";
        case PHAssetCollectionSubtypeSmartAlbumBursts: return @"Серии";
        case PHAssetCollectionSubtypeAlbumMyPhotoStream: return @"Мой фотопоток";
        default: return album.localizedTitle;
    }
}`);
replace('QBAlbumsViewController.m', 'assetCollection.localizedTitle', 'UniverAlbumTitle(assetCollection)');
replace('QBAssetsViewController.m', 'self.assetCollection.localizedTitle', 'UniverAlbumTitle(self.assetCollection)');
