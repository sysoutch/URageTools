# Seamless Texture Maker

Make a texture repeat horizontally, vertically, or in both directions. Edit and export locally in the browser.

![Seamless Texture Maker demo](thumbnail.png)

1. Choose or drop an image.
2. Under **Match edges**, choose **X only** for left/right edges, **Y only** for top/bottom edges, or **Both**.
3. Choose **Soft blend** for an even transition, **Organic blend** for an irregular transition, or **Mirror** to reflect the image along the selected axes. Blend width controls the part of each edge that is changed. A width of zero matches the outermost pixels. Seam hue tints the blend.
4. Use **Tile** to inspect the output, **Repeat** to check how the edges join, or **Original** to compare with the source. The repeat count applies only to the chosen axes. The 3D preview also supports plane, box, and sphere views.
5. Select **Download PNG** to save the tile at the original image dimensions.

The 2D preview and PNG export work without WebGL. The repeat preview does not change the size or contents of the downloaded tile.
