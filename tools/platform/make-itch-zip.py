"""Create an itch.io-compatible ZIP with index.html at the archive root."""
import pathlib
import sys
import zipfile

root = pathlib.Path(sys.argv[1]).resolve()
zip_path = pathlib.Path(sys.argv[2]).resolve()
zip_path.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED, compresslevel=9, allowZip64=True) as archive:
	for item in sorted(root.rglob('*')):
		if item.is_symlink():
			raise ValueError(f'Symlink forbidden: {item}')
		if item.is_file():
			archive.write(item, arcname=item.relative_to(root).as_posix())
with zipfile.ZipFile(zip_path, 'r') as archive:
	if archive.testzip() is not None:
		raise RuntimeError('ZIP integrity check failed')
	if 'index.html' not in archive.namelist():
		raise RuntimeError('index.html is not at ZIP root')
print(f'ZIP_READY {zip_path} bytes={zip_path.stat().st_size}')
