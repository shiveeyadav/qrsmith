# Decode QR codes with the system libzbar (the reader many phone apps are built on), through ctypes.
import ctypes, cv2
Z = ctypes.CDLL('libzbar.so.0')
Z.zbar_image_scanner_create.restype = ctypes.c_void_p; Z.zbar_image_create.restype = ctypes.c_void_p
Z.zbar_image_first_symbol.restype = ctypes.c_void_p; Z.zbar_image_first_symbol.argtypes = [ctypes.c_void_p]
Z.zbar_symbol_get_data.restype = ctypes.c_char_p; Z.zbar_symbol_get_data.argtypes = [ctypes.c_void_p]
Z.zbar_scan_image.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
for f in ('zbar_image_set_format', 'zbar_image_set_size', 'zbar_image_set_data', 'zbar_image_scanner_set_config'): getattr(Z, f).argtypes = None
def zdecode(path, scale=1.0):
    g = cv2.imread(path, cv2.IMREAD_GRAYSCALE)
    if scale != 1: g = cv2.resize(g, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    h, w = g.shape; buf = g.tobytes()
    sc = Z.zbar_image_scanner_create(); Z.zbar_image_scanner_set_config(ctypes.c_void_p(sc), 0, 0, 1)
    im = Z.zbar_image_create(); Z.zbar_image_set_format(ctypes.c_void_p(im), ctypes.c_ulong(0x30303859))  # 'Y800'
    Z.zbar_image_set_size(ctypes.c_void_p(im), ctypes.c_uint(w), ctypes.c_uint(h))
    Z.zbar_image_set_data(ctypes.c_void_p(im), ctypes.c_char_p(buf), ctypes.c_ulong(len(buf)), None)
    n = Z.zbar_scan_image(sc, im); s = Z.zbar_image_first_symbol(im)
    return Z.zbar_symbol_get_data(s).decode('utf-8', 'replace') if n > 0 and s else ''
if __name__ == '__main__':
    import sys
    for p in sys.argv[1:]: print(p, repr(zdecode(p) or zdecode(p, .5)))
