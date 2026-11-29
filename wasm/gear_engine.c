#include <stdint.h>

#define PI 3.14159265358979323846f

static float maxf(float a, float b) { return a > b ? a : b; }
static float minf(float a, float b) { return a < b ? a : b; }
static float absf(float a) { return a < 0.0f ? -a : a; }

/* Simple fast expf/lnf-free fractional power approximation for x in [0.05, 1.0] */
static float pow_infill(float x) {
    /* x^1.25 = x * x^0.25 = x * sqrt(sqrt(x)) */
    if (x <= 0.0f) return 0.0f;
    float s1 = __builtin_sqrtf(x);
    float s2 = __builtin_sqrtf(s1);
    return x * s2;
}

float calc_module(float radius, float teeth) {
    return (teeth > 0.0f) ? (2.0f * radius) / teeth : 0.0f;
}

float calc_circumference(float radius) {
    return 2.0f * PI * radius;
}

float calc_outer_diameter(float radius, float teeth) {
    float m = calc_module(radius, teeth);
    return 2.0f * (radius + 0.9f * m);
}

float calc_root_radius(float radius, float teeth) {
    float m = calc_module(radius, teeth);
    return maxf(radius - 1.15f * m, 4.0f);
}

void calc_kinematics(
    float drive_rpm,
    float z1,
    float z2,
    float radius1,
    float input_turns,
    float duration_sec,
    int32_t coaxial,
    float* out_ptr
) {
    float ratio = coaxial ? 1.0f : (z2 > 0.0f ? z1 / z2 : 1.0f);
    float out_rpm = drive_rpm * ratio;
    float out_turns = input_turns * ratio;
    float omega1 = (drive_rpm * 2.0f * PI) / 60.0f;
    float linear_speed = omega1 * radius1;
    float total_turns = (drive_rpm / 60.0f) * duration_sec;

    out_ptr[0] = ratio;
    out_ptr[1] = out_rpm;
    out_ptr[2] = out_turns;
    out_ptr[3] = linear_speed;
    out_ptr[4] = total_turns;
}

float calc_mesh_volume(const float* tri_ptr, int32_t float_count) {
    float total = 0.0f;
    for (int32_t i = 0; i + 8 < float_count; i += 9) {
        float ax = tri_ptr[i],     ay = tri_ptr[i + 1], az = tri_ptr[i + 2];
        float bx = tri_ptr[i + 3], by = tri_ptr[i + 4], bz = tri_ptr[i + 5];
        float cx = tri_ptr[i + 6], cy = tri_ptr[i + 7], cz = tri_ptr[i + 8];

        float cross_x = by * cz - bz * cy;
        float cross_y = bz * cx - bx * cz;
        float cross_z = bx * cy - by * cx;
        total += (ax * cross_x + ay * cross_y + az * cross_z) / 6.0f;
    }
    return absf(total);
}

void estimate_3mf_load(
    float vol_mm3,
    float face_width_mm,
    float pitch_radius_mm,
    float tensile_mpa,
    float density,
    float infill_pct,
    int32_t pattern_id,
    float walls,
    float tolerance_mm,
    float safety_factor,
    float* out_ptr
) {
    float infill = maxf(10.0f, minf(100.0f, infill_pct));
    float w = maxf(1.0f, minf(10.0f, walls));
    float tol = maxf(0.02f, minf(1.0f, tolerance_mm));
    float sf = maxf(1.0f, minf(6.0f, safety_factor));

    float pattern_factor = 1.0f;
    if (pattern_id == 0) pattern_factor = 1.05f;      /* gyroid */
    else if (pattern_id == 1) pattern_factor = 1.00f; /* honeycomb */
    else if (pattern_id == 2) pattern_factor = 0.92f; /* grid */
    else if (pattern_id == 3) pattern_factor = 0.85f; /* rectilinear */
    else if (pattern_id == 4) pattern_factor = 0.96f; /* concentric */

    float infill_factor = 0.25f + 0.75f * pow_infill(infill / 100.0f);
    float wall_factor = minf(1.15f, 0.78f + w * 0.06f);
    float fdm_anisotropy = 0.68f;

    float est_module = maxf(1.2f, pitch_radius_mm / 12.0f);
    float tooth_root = 1.6f * est_module;
    float eff_root = maxf(0.4f, tooth_root - 2.0f * tol);
    float tol_ratio = eff_root / tooth_root;
    float tol_factor = tol_ratio * tol_ratio;
    float tol_loss_pct = (1.0f - tol_factor) * 100.0f;

    float sigma_allow =
        (tensile_mpa * 0.45f * infill_factor * pattern_factor * wall_factor * fdm_anisotropy) / sf;

    float lewis_y = 0.32f;
    float tooth_load_n = sigma_allow * face_width_mm * est_module * lewis_y * tol_factor;
    float tooth_load_kgf = tooth_load_n / 9.80665f;
    float max_torque_nm = tooth_load_n * (pitch_radius_mm / 1000.0f);

    float approx_area = maxf(10.0f, vol_mm3 / maxf(1.0f, face_width_mm));
    float static_load_kgf = (sigma_allow * approx_area * 0.35f) / 9.80665f;

    float vol_cm3 = vol_mm3 / 1000.0f;
    float weight_g = vol_cm3 * density * (0.20f + 0.80f * (infill / 100.0f));

    out_ptr[0] = weight_g;
    out_ptr[1] = tooth_load_n;
    out_ptr[2] = tooth_load_kgf;
    out_ptr[3] = max_torque_nm;
    out_ptr[4] = static_load_kgf;
    out_ptr[5] = tol_loss_pct;
}
