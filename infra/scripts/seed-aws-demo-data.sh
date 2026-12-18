#!/usr/bin/env bash
set -euo pipefail

# Seeds AWS demo reference data for the Cognito demo accounts:
#   - user rows for the NGO and volunteer accounts (with NGO scope linked)
#   - a verified NGO network across Indian cities (real NGO names + programmes)
#   - volunteer profiles in each city
#   - stock inventory for every NGO
# Safe to re-run: every item is upserted by primary key.
#
# Usage:
#   USER_POOL_ID=ap-south-1_xxxxxxxxx AWS_REGION=ap-south-1 \
#     AWS_PROFILE=warmthos ./infra/scripts/seed-aws-demo-data.sh

REGION="${AWS_REGION:-ap-south-1}"
USER_POOL_ID="${USER_POOL_ID:?Set USER_POOL_ID to the Cognito user pool id}"

USERS_TABLE="${USERS_TABLE:-warmthos-users}"
NGOS_TABLE="${NGOS_TABLE:-warmthos-ngos}"
VOLUNTEERS_TABLE="${VOLUNTEERS_TABLE:-warmthos-volunteers}"
INVENTORY_TABLE="${INVENTORY_TABLE:-warmthos-inventory}"

NGO_EMAIL="${NGO_EMAIL:-demo.ngo@example.com}"
NGO_NAME="${NGO_NAME:-Demo NGO}"
VOLUNTEER_EMAIL="${VOLUNTEER_EMAIL:-demo.volunteer@example.com}"
VOLUNTEER_NAME="${VOLUNTEER_NAME:-Demo Volunteer}"
ADMIN_EMAIL="${ADMIN_EMAIL:-demo.admin@example.com}"

DEMO_NGO_ID="ngo_demo_delhi"
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

cognito_sub() {
  local email="$1" sub
  sub="$(aws cognito-idp list-users \
    --region "$REGION" \
    --user-pool-id "$USER_POOL_ID" \
    --filter "email = \"$email\"" \
    --query "Users[0].Attributes[?Name=='sub']|[0].Value" \
    --output text)"
  if [[ -z "$sub" || "$sub" == "None" ]]; then
    echo "Cognito user not found for $email in pool $USER_POOL_ID" >&2
    exit 1
  fi
  printf '%s' "$sub"
}

# Builds a DynamoDB list of strings from arguments: json_ss "A" "B C"
json_ss() {
  local out="" item
  for item in "$@"; do
    out+="${out:+,}{\"S\":\"${item}\"}"
  done
  printf '[%s]' "$out"
}

NGO_SUB="$(cognito_sub "$NGO_EMAIL")"
VOLUNTEER_SUB="$(cognito_sub "$VOLUNTEER_EMAIL")"
ADMIN_SUB="$(cognito_sub "$ADMIN_EMAIL")"
VOLUNTEER_ID="vol_${VOLUNTEER_SUB}"

put_user() {
  local user_id="$1" email="$2" name="$3" role="$4" ngo_ids_json="${5:-[]}"
  aws dynamodb put-item --region "$REGION" --table-name "$USERS_TABLE" --item "{
    \"userId\":{\"S\":\"$user_id\"},
    \"email\":{\"S\":\"$email\"},
    \"name\":{\"S\":\"$name\"},
    \"role\":{\"S\":\"$role\"},
    \"phone\":{\"S\":\"\"},
    \"region\":{\"S\":\"Delhi\"},
    \"ngoIds\":{\"L\":$ngo_ids_json},
    \"preferences\":{\"M\":{\"inApp\":{\"BOOL\":true}}},
    \"createdAt\":{\"S\":\"$NOW\"},
    \"updatedAt\":{\"S\":\"$NOW\"}
  }"
}

# put_ngo <ngoId> <ownerUserId> <name> <region> <address> <lat> <lng> <radiusKm>
#         <categories csv> <programs pipe-separated> <contactEmail> <contactPhone>
put_ngo() {
  local ngo_id="$1" owner="$2" name="$3" region="$4" address="$5"
  local latitude="$6" longitude="$7" radius="$8"
  local category_csv="$9" program_csv="${10}" email="${11}" phone="${12}"
  local -a categories programs
  local old_ifs="$IFS"
  IFS=',' read -r -a categories <<< "$category_csv"
  IFS='|' read -r -a programs <<< "$program_csv"
  IFS="$old_ifs"
  aws dynamodb put-item --region "$REGION" --table-name "$NGOS_TABLE" --item "{
    \"ngoId\":{\"S\":\"$ngo_id\"},
    \"ownerUserId\":{\"S\":\"$owner\"},
    \"name\":{\"S\":\"$name\"},
    \"region\":{\"S\":\"$region\"},
    \"address\":{\"S\":\"$address\"},
    \"latitude\":{\"N\":\"$latitude\"},
    \"longitude\":{\"N\":\"$longitude\"},
    \"coverageRadiusKm\":{\"N\":\"$radius\"},
    \"categories\":{\"L\":$(json_ss "${categories[@]}")},
    \"programs\":{\"L\":$(json_ss "${programs[@]}")},
    \"contactEmail\":{\"S\":\"$email\"},
    \"contactPhone\":{\"S\":\"$phone\"},
    \"verificationStatus\":{\"S\":\"VERIFIED\"},
    \"documents\":{\"L\":[]},
    \"verifiedBy\":{\"S\":\"$ADMIN_SUB\"},
    \"verifiedAt\":{\"S\":\"$NOW\"},
    \"rejectionReason\":{\"S\":\"\"},
    \"createdAt\":{\"S\":\"$NOW\"},
    \"updatedAt\":{\"S\":\"$NOW\"}
  }"
}

# put_volunteer <slug> <name> <region> <lat> <lng> <skills csv> <vehicle>
put_volunteer() {
  local slug="$1" name="$2" region="$3" latitude="$4" longitude="$5"
  local skill_csv="$6" vehicle="$7"
  local -a skills
  local old_ifs="$IFS"
  IFS=',' read -r -a skills <<< "$skill_csv"
  IFS="$old_ifs"
  local user_id="usr_seed_${slug}"
  local volunteer_id="vol_${user_id}"
  aws dynamodb put-item --region "$REGION" --table-name "$VOLUNTEERS_TABLE" --item "{
    \"volunteerId\":{\"S\":\"$volunteer_id\"},
    \"userId\":{\"S\":\"$user_id\"},
    \"name\":{\"S\":\"$name\"},
    \"region\":{\"S\":\"$region\"},
    \"latitude\":{\"N\":\"$latitude\"},
    \"longitude\":{\"N\":\"$longitude\"},
    \"skills\":{\"L\":$(json_ss "${skills[@]}")},
    \"vehicle\":{\"S\":\"$vehicle\"},
    \"availability\":{\"S\":\"AVAILABLE\"},
    \"createdAt\":{\"S\":\"$NOW\"},
    \"updatedAt\":{\"S\":\"$NOW\"}
  }"
}

# put_inventory <ngoId> <region> <"CATEGORY:qty,CATEGORY:qty">
put_inventory() {
  local ngo_id="$1" region="$2" stock_csv="$3" entry category qty
  local -a stock
  local old_ifs="$IFS"
  IFS=',' read -r -a stock <<< "$stock_csv"
  IFS="$old_ifs"
  for entry in "${stock[@]}"; do
    category="${entry%%:*}"
    qty="${entry##*:}"
    aws dynamodb put-item --region "$REGION" --table-name "$INVENTORY_TABLE" --item "{
      \"ngoId\":{\"S\":\"$ngo_id\"},
      \"category\":{\"S\":\"$category\"},
      \"region\":{\"S\":\"$region\"},
      \"availableQuantity\":{\"N\":\"$qty\"},
      \"reservedQuantity\":{\"N\":\"0\"},
      \"createdAt\":{\"S\":\"$NOW\"},
      \"updatedAt\":{\"S\":\"$NOW\"}
    }"
  done
}

# ── Demo accounts ───────────────────────────────────────────────────────────
put_user "$NGO_SUB" "$NGO_EMAIL" "$NGO_NAME" "NGO" "[{\"S\":\"$DEMO_NGO_ID\"}]"
put_user "$VOLUNTEER_SUB" "$VOLUNTEER_EMAIL" "$VOLUNTEER_NAME" "VOLUNTEER"

# Existing demo volunteer account profile
aws dynamodb put-item --region "$REGION" --table-name "$VOLUNTEERS_TABLE" --item "{
  \"volunteerId\":{\"S\":\"$VOLUNTEER_ID\"},
  \"userId\":{\"S\":\"$VOLUNTEER_SUB\"},
  \"name\":{\"S\":\"$VOLUNTEER_NAME\"},
  \"region\":{\"S\":\"Delhi\"},
  \"latitude\":{\"N\":\"28.6448\"},
  \"longitude\":{\"N\":\"77.2167\"},
  \"skills\":{\"L\":[{\"S\":\"Driving\"},{\"S\":\"Loading\"},{\"S\":\"Sorting\"}]},
  \"vehicle\":{\"S\":\"Bicycle\"},
  \"availability\":{\"S\":\"AVAILABLE\"},
  \"createdAt\":{\"S\":\"$NOW\"},
  \"updatedAt\":{\"S\":\"$NOW\"}
}"

# ── NGO network (verified) ──────────────────────────────────────────────────
# Delhi
put_ngo "$DEMO_NGO_ID" "$NGO_SUB" "Goonj" "Delhi" "Sarita Vihar, New Delhi" \
  28.6139 77.2090 50 "BLANKETS,CLOTHES,FOOD" \
  "Rahat - Disaster Relief|Cloth for Work|School to School|Not Just a Piece of Cloth" \
  "$NGO_EMAIL" "+91-00000-00001"
put_inventory "$DEMO_NGO_ID" "Delhi" "BLANKETS:60,CLOTHES:40,FOOD:80,MEDICINES:30,SHELTER:20"

put_ngo "ngo_seed_delhi_uday" "usr_seed_ngo_delhi_uday" "Uday Foundation" "Delhi" \
  "Civil Lines, New Delhi" 28.6760 77.2220 30 "BLANKETS,CLOTHES,MEDICINES" \
  "Blanket Distribution Drive|Health & Medical Camps|Disaster Relief" \
  "contact.uday@example.com" "+91-00000-00002"
put_inventory "ngo_seed_delhi_uday" "Delhi" "BLANKETS:120,CLOTHES:70,MEDICINES:45"

# Noida
put_ngo "ngo_seed_noida_rha" "usr_seed_ngo_noida_rha" "Robin Hood Army" "Noida" \
  "Sector 62, Noida" 28.6270 77.3700 40 "FOOD" \
  "Hunger Relief Drives|Robin Hood Academy" \
  "contact.rha@example.com" "+91-00000-00003"
put_inventory "ngo_seed_noida_rha" "Noida" "FOOD:150"

# Mumbai
put_ngo "ngo_seed_mumbai_smile" "usr_seed_ngo_mumbai_smile" "Smile Foundation" "Mumbai" \
  "Andheri East, Mumbai" 19.1136 72.8697 40 "FOOD,MEDICINES,CLOTHES" \
  "Swabhiman - Health|Shiksha Na Ruke - Education|STeP - Livelihood" \
  "contact.smile@example.com" "+91-00000-00004"
put_inventory "ngo_seed_mumbai_smile" "Mumbai" "FOOD:90,MEDICINES:55,CLOTHES:65"

put_ngo "ngo_seed_mumbai_dfy" "usr_seed_ngo_mumbai_dfy" "Doctors For You" "Mumbai" \
  "Bandra West, Mumbai" 19.0596 72.8295 45 "MEDICINES,SHELTER,BLANKETS,FOOD" \
  "Disaster Response & Relief|Medical Camps|Mobile Health Clinics" \
  "contact.dfy@example.com" "+91-00000-00005"
put_inventory "ngo_seed_mumbai_dfy" "Mumbai" "MEDICINES:110,SHELTER:35,BLANKETS:45,FOOD:60"

put_ngo "ngo_seed_mumbai_cry" "usr_seed_ngo_mumbai_cry" "CRY - Child Rights and You" "Mumbai" \
  "Powai, Mumbai" 19.0760 72.8777 35 "MEDICINES,FOOD,SHELTER" \
  "Child Health & Nutrition|Child Education|Child Protection" \
  "contact.cry@example.com" "+91-00000-00006"
put_inventory "ngo_seed_mumbai_cry" "Mumbai" "MEDICINES:50,FOOD:75,SHELTER:25"

# Bengaluru
put_ngo "ngo_seed_bengaluru_apf" "usr_seed_ngo_bengaluru_apf" "Akshaya Patra Foundation" "Bengaluru" \
  "Vasanthapura, Bengaluru" 12.9716 77.5946 40 "FOOD" \
  "Mid-Day Meal Programme|Anganwadi Nutrition Programme|Disaster Relief" \
  "contact.akshayapatra@example.com" "+91-00000-00007"
put_inventory "ngo_seed_bengaluru_apf" "Bengaluru" "FOOD:250"

# Chennai
put_ngo "ngo_seed_chennai_rapid" "usr_seed_ngo_chennai_rapid" "Rapid Response" "Chennai" \
  "Tirumullaivoyal, Chennai" 13.1150 80.0300 60 "FOOD,MEDICINES,SHELTER,BLANKETS,CLOTHES" \
  "Disaster Relief|Disaster Preparedness|Disaster Recovery|Blanket Initiative" \
  "contact.rapidresponse@example.com" "+91-00000-00008"
put_inventory "ngo_seed_chennai_rapid" "Chennai" "FOOD:140,MEDICINES:85,SHELTER:60,BLANKETS:95,CLOTHES:70"

# Kolkata
put_ngo "ngo_seed_kolkata_cini" "usr_seed_ngo_kolkata_cini" "CINI - Child in Need Institute" "Kolkata" \
  "Behala, Kolkata" 22.5726 88.3639 35 "FOOD,MEDICINES,SHELTER" \
  "Child Health & Nutrition|Adolescent Health|Child Protection" \
  "contact.cini@example.com" "+91-00000-00009"
put_inventory "ngo_seed_kolkata_cini" "Kolkata" "FOOD:100,MEDICINES:60,SHELTER:30"

# Hyderabad
put_ngo "ngo_seed_hyderabad_ircs" "usr_seed_ngo_hyderabad_ircs" "Indian Red Cross Society - Telangana State Branch" "Hyderabad" \
  "Hyderabad, Telangana" 17.3850 78.4867 40 "MEDICINES,SHELTER,FOOD,BLANKETS" \
  "Disaster Relief|First Aid & Health|Blood Services" \
  "contact.ircs.telangana@example.com" "+91-00000-00010"
put_inventory "ngo_seed_hyderabad_ircs" "Hyderabad" "MEDICINES:90,SHELTER:40,FOOD:80,BLANKETS:55"

# Pune
put_ngo "ngo_seed_pune_dgs" "usr_seed_ngo_pune_dgs" "Deep Griha Society" "Pune" \
  "Tadiwala Road, Pune" 18.5204 73.8567 30 "MEDICINES,FOOD,CLOTHES" \
  "Aadhar Kendra Child Sponsorship|Asimit Women's Empowerment|Vriddha Mitra Senior Citizen Programme|Community Health Clinics" \
  "contact.deepgriha@example.com" "+91-00000-00011"
put_inventory "ngo_seed_pune_dgs" "Pune" "MEDICINES:70,FOOD:95,CLOTHES:50"

# Jaipur
put_ngo "ngo_seed_jaipur_iindia" "usr_seed_ngo_jaipur_iindia" "I-India" "Jaipur" \
  "Ajmer Road, Jaipur" 26.9124 75.7873 40 "FOOD,MEDICINES,SHELTER,CLOTHES" \
  "Free Formal Education Programme|Healthcare Programme|Annapurna Nutrition Programme|Ladli Vocational Training" \
  "contact.iindia@example.com" "+91-00000-00012"
put_inventory "ngo_seed_jaipur_iindia" "Jaipur" "FOOD:120,MEDICINES:65,SHELTER:25,CLOTHES:60"

# ── Volunteer pool across cities ────────────────────────────────────────────
put_volunteer "delhi_rohan" "Rohan Sharma" "Delhi" 28.6448 77.2167 "Driving,First Aid,Loading" "Motorbike"
put_volunteer "delhi_priya" "Priya Verma" "Delhi" 28.5921 77.2290 "Sorting,Cooking,Data entry" "Bicycle"
put_volunteer "mumbai_aditya" "Aditya Kulkarni" "Mumbai" 19.0760 72.8777 "Driving,First Aid,Loading" "Scooter"
put_volunteer "mumbai_sneha" "Sneha Desai" "Mumbai" 19.0330 72.8560 "Counselling,Sorting,Cooking" "Bicycle"
put_volunteer "bengaluru_karthik" "Karthik Rao" "Bengaluru" 12.9716 77.5946 "Driving,Loading" "Motorbike"
put_volunteer "bengaluru_ananya" "Ananya Reddy" "Bengaluru" 12.9352 77.6245 "Sorting,Data entry,Counselling" "Bicycle"
put_volunteer "chennai_karthikeyan" "Karthikeyan M" "Chennai" 13.0827 80.2707 "Driving,First Aid" "Van"
put_volunteer "chennai_divya" "Divya Subramanian" "Chennai" 13.0569 80.2425 "Cooking,Counselling,Sorting" "Bicycle"
put_volunteer "kolkata_sourav" "Sourav Chatterjee" "Kolkata" 22.5726 88.3639 "Driving,Loading" "Motorbike"
put_volunteer "kolkata_ritu" "Ritu Bose" "Kolkata" 22.5350 88.3650 "Cooking,Sorting,Data entry" "Bicycle"
put_volunteer "hyderabad_arif" "Mohammed Arif" "Hyderabad" 17.3850 78.4867 "Driving,First Aid,Loading" "Car"
put_volunteer "hyderabad_sravani" "Sravani Reddy" "Hyderabad" 17.4239 78.4738 "Counselling,Data entry,Sorting" "Scooter"
put_volunteer "pune_siddharth" "Siddharth Joshi" "Pune" 18.5204 73.8567 "Driving,Loading" "Motorbike"
put_volunteer "pune_pooja" "Pooja Kulkarni" "Pune" 18.5089 73.9260 "Sorting,Cooking,Counselling" "Bicycle"
put_volunteer "jaipur_vikram" "Vikram Rathore" "Jaipur" 26.9124 75.7873 "Driving,First Aid" "Motorbike"
put_volunteer "jaipur_neha" "Neha Agarwal" "Jaipur" 26.8500 75.8000 "Sorting,Data entry" "Bicycle"
put_volunteer "noida_harsh" "Harsh Tyagi" "Noida" 28.6270 77.3700 "Driving,Loading,Sorting" "Motorbike"
put_volunteer "noida_simran" "Simran Kaur" "Noida" 28.5700 77.3200 "Cooking,Counselling" "Bicycle"

echo "Seeded AWS demo data:"
echo "  12 verified NGOs across Delhi, Noida, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Pune and Jaipur"
echo "  $((18)) city volunteers + demo volunteer (${VOLUNTEER_ID})"
echo "  Demo NGO account (${NGO_EMAIL}) owns ${DEMO_NGO_ID} (Goonj)"
