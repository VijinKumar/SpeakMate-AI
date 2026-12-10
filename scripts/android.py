from pathlib import Path
import xml.etree.ElementTree as E
import shutil
p=Path('android/app/src/main/AndroidManifest.xml'); E.register_namespace('android','http://schemas.android.com/apk/res/android'); t=E.parse(p); root=t.getroot(); ns='{http://schemas.android.com/apk/res/android}';
if not any(x.get(ns+'name')=='android.permission.RECORD_AUDIO' for x in root.findall('uses-permission')): E.SubElement(root,'uses-permission',{ns+'name':'android.permission.RECORD_AUDIO'})
t.write(p,encoding='utf-8',xml_declaration=True)
for f in Path('android/app/src/main/res').glob('mipmap-*/ic_launcher*.png'): shutil.copyfile('public/icon-192.png',f)
