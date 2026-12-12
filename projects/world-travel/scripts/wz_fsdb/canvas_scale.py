"""CMS canvas storage scale, independent of pixel format and PNG display size."""
from copy import copy


def canvas_scale(canvas):
    # wz-python calls the byte following the pixel format `format2`.
    scale = canvas.format2
    if type(scale) is not int or not 0 <= scale <= 16:
        raise ValueError(f"invalid canvas scale: {scale!r}")
    return scale


def decode_scaled_canvas(canvas, decode_canvas, region="EMS"):
    """Decode stored pixels, expand by 2**scale, and clip the final edge block.

    A resize directly to the declared dimensions redistributes partial blocks;
    a format+scale sum instead selects an unrelated pixel decoder.
    """
    scale = canvas_scale(canvas)
    if scale == 0:
        return decode_canvas(canvas, region=region)
    from PIL import Image
    factor = 2 ** scale
    stored = copy(canvas)
    stored.width = (canvas.width + factor - 1) // factor
    stored.height = (canvas.height + factor - 1) // factor
    stored.format2 = 0
    decoded = decode_canvas(stored, region=region)
    # Inverse mapping preserves each factor-sized block without allocating the
    # unclipped 65536x65536 surface a large scale and tiny canvas could imply.
    return decoded.transform((canvas.width, canvas.height), Image.Transform.AFFINE,
                             (1 / factor, 0, 0, 0, 1 / factor, 0),
                             resample=Image.Resampling.NEAREST)
