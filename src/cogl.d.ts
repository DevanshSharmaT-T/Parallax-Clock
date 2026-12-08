// GNOME Shell 46 imports Cogl without a version and gets mutter's Cogl 14.
declare module 'gi://Cogl' {
    import Cogl14 from '@girs/cogl-14';
    export default Cogl14;
}
