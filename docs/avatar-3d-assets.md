# 3D avatar assets and licences

Everything in `apps/web/public/avatar3d` is either made by our own scripts or built from files under
CC0 1.0 (public domain dedication: free to use, change and sell, no credit needed). We credit
them anyway. Nothing comes from Bitmoji, Snapchat, Meta or Ready Player Me.

| What                                                                                                                                            | Source                                                                                                   | Licence |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------- |
| Body mesh, body and face shapes, skeleton, skin, eyes, teeth, lashes, some clothes and hair                                                     | MakeHuman core assets, through npm `ara3d-data` 1.4.0 (Data Collection AB, Joel Palmius, Jonas Hauquier) | CC0 1.0 |
| Suits, dresses and hairstyles from MakeHuman community packs suits01, dress01, hair01 (same npm package)                                        | Margaret Toigo, Elvaerwyn, culturalibre, RehmanPolanski, aethelraed, mindfront, wdg                      | CC0 1.0 |
| 14 photo places (apartment, city, dawn, esplanade, forest, hall, lobby, park, sky, sunrise, sunset, venice, warehouse and others cut from them) | npm `@pmndrs/assets` 1.7.0, HDRIs that come from Poly Haven                                              | CC0 1.0 |
| Sarees, kurtas, sherwanis, turbans, jackets, shoes, glasses, jewellery, beards, prints, painted places, poses, held items                       | made for SampConnect by `scripts/avatar3d` and `apps/web/lib/avatar3d`                                   | ours    |

Only data was read from these packages; none of their code runs or ships. The npm package
`makehuman-data` (AGPL) and CMU motion capture were looked at and not used.

To rebuild: download the packages with `npm pack`, unpack them outside the repository, then

```sh
cd scripts/avatar3d
python3 build.py <ara3d-data>/assets          # shapes, clothes, textures (numpy, Pillow, scipy)
node pictures/run.cjs places <hdr folder>     # photo places
node pictures/run.cjs thumbs                  # thumbnails
```

Raise `AVATAR_3D_VERSION` in `packages/contracts/src/avatar3d.ts` afterwards: files are cached for a
year.
